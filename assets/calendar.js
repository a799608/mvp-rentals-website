// MVP Rentals — interactive month-grid calendar.
// Loads availability from the GAS endpoint, renders one month at a time,
// and emits onChange whenever the user picks a check-in/check-out range.
// Convention: weekend = Fri + Sat night. Weekday = Sun-Thu night.

(function () {
  "use strict";

  function ymd(date) {
    var y = date.getFullYear();
    var m = String(date.getMonth() + 1).padStart(2, "0");
    var d = String(date.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
  }

  function parseYmd(s) {
    var parts = s.split("-").map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  // Today's date in Eastern time (Will 2026-10-13: everything Eastern), as a local
  // midnight Date so it compares with the grid's cell dates on any device.
  function etToday() {
    return parseYmd(new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York",
      year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()));
  }

  function isWeekendNight(date) {
    var dow = date.getDay(); // 0=Sun, 5=Fri, 6=Sat
    return dow === 5 || dow === 6;
  }

  function addDays(date, n) {
    var d = new Date(date);
    d.setDate(d.getDate() + n);
    return d;
  }

  function startOfMonth(date) {
    return new Date(date.getFullYear(), date.getMonth(), 1);
  }

  function nightsBetween(checkIn, checkOut) {
    var ms = parseYmd(checkOut) - parseYmd(checkIn);
    return Math.round(ms / (1000 * 60 * 60 * 24));
  }

  function fmtMoney(n) {
    if (typeof n !== "number" || isNaN(n)) return "";
    return "$" + n.toFixed(0);
  }

  // Home names are compared in capitals (Will 2026-12-03: "upcase(property) = upcase(property)"),
  // so "MacCauley" also takes the stays the file holds under "MACCAULEY".
  function rangesFor(map, name) {
    var want = String(name || "").toUpperCase();
    var out = [];
    Object.keys(map || {}).forEach(function (k) {
      if (k.toUpperCase() === want) out = out.concat(map[k] || []);
    });
    return out;
  }

  // Fetch availability JSON from the GAS endpoint.
  // Returns Promise<Array<[checkInYmd, checkOutYmd]>> for the given property.
  async function fetchAvailability(propertyName, endpoint) {
    if (!endpoint || endpoint.indexOf("@") === 0) {
      console.warn("Availability endpoint not configured; treating all dates as open.");
      return [];
    }
    try {
      var res = await fetch(endpoint, { method: "GET" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      var json = await res.json();
      return rangesFor(json, propertyName);
    } catch (err) {
      console.warn("Availability fetch failed:", err);
      return [];
    }
  }

  // Build a Set<ymd> of every date that is inside any booked range.
  // A booked range is [checkIn, checkOut). The checkout day itself is open.
  function buildBookedSet(ranges) {
    var booked = new Set();
    ranges.forEach(function (r) {
      if (!r || r.length < 2) return;
      var start = parseYmd(r[0]);
      var end = parseYmd(r[1]);
      var d = new Date(start);
      while (d < end) {
        booked.add(ymd(d));
        d = addDays(d, 1);
      }
    });
    return booked;
  }

  function makeCalendar(opts) {
    var container = opts.container;
    var property = opts.property;
    var onChange = opts.onChange || function () {};
    var endpoint = opts.endpoint;
    var monthsToShow = opts.months || 12;   // rolling 12 months from this month (Will 2026-12-03; was 3)

    var bookedSet = new Set();
    var checkIn = null;
    var checkOut = null;
    var pendingInitial = null;
    if (opts.initialCheckIn && opts.initialCheckOut && opts.initialCheckIn < opts.initialCheckOut) {
      pendingInitial = { ci: opts.initialCheckIn, co: opts.initialCheckOut };
    }

    container.innerHTML = "";

    var monthsWrap = document.createElement("div");
    monthsWrap.className = "calendar-months";
    container.appendChild(monthsWrap);

    var legend = document.createElement("div");
    legend.className = "calendar-legend";
    legend.innerHTML =
      '<span><span class="swatch" style="background:#174d1c"></span>Available</span>' +
      '<span><span class="swatch" style="background:#8a8f8a"></span>Booked</span>' +
      '<span><span class="swatch" style="background:#C8990A"></span>Selected</span>';
    container.appendChild(legend);

    function emitChange() {
      if (!checkIn || !checkOut) {
        onChange({ checkIn: null, checkOut: null, nights: 0, weekendNights: 0, weekdayNights: 0 });
        return;
      }
      var nights = nightsBetween(checkIn, checkOut);
      var d = parseYmd(checkIn);
      var weekendNights = 0, weekdayNights = 0;
      for (var i = 0; i < nights; i++) {
        if (isWeekendNight(d)) weekendNights++; else weekdayNights++;
        d = addDays(d, 1);
      }
      onChange({
        checkIn: checkIn, checkOut: checkOut, nights: nights,
        weekendNights: weekendNights, weekdayNights: weekdayNights,
      });
    }

    function rangeIsClear(startYmd, endYmd) {
      var d = parseYmd(startYmd);
      var e = parseYmd(endYmd);
      while (d < e) {
        if (bookedSet.has(ymd(d))) return false;
        d = addDays(d, 1);
      }
      return true;
    }

    function handleCellClick(cellYmd) {
      if (!checkIn || (checkIn && checkOut)) {
        checkIn = cellYmd; checkOut = null;
      } else {
        if (cellYmd <= checkIn) { checkIn = cellYmd; checkOut = null; }
        else if (!rangeIsClear(checkIn, cellYmd)) { checkIn = cellYmd; checkOut = null; }
        else { checkOut = cellYmd; }
      }
      renderAll();
      emitChange();
    }

    function renderMonth(monthDate) {
      var wrap = document.createElement("div");
      wrap.className = "calendar-month";

      var label = document.createElement("div");
      label.className = "calendar-month-label";
      label.textContent = monthDate.toLocaleString("en-US", { month: "long", year: "numeric" });
      wrap.appendChild(label);

      var grid = document.createElement("div");
      grid.className = "calendar-grid";
      wrap.appendChild(grid);

      var today = etToday();
      var dows = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
      dows.forEach(function (d) {
        var hd = document.createElement("div");
        hd.className = "cal-dow";
        hd.textContent = d;
        grid.appendChild(hd);
      });

      var first = new Date(monthDate);
      var firstDow = first.getDay();
      var daysInMonth = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0).getDate();
      for (var i = 0; i < firstDow; i++) {
        var empty = document.createElement("div");
        empty.className = "cal-cell empty";
        grid.appendChild(empty);
      }
      for (var dnum = 1; dnum <= daysInMonth; dnum++) {
        var cellDate = new Date(monthDate.getFullYear(), monthDate.getMonth(), dnum);
        var cellYmd = ymd(cellDate);
        var isPast = cellDate < today;
        var isBooked = bookedSet.has(cellYmd);
        var cell = document.createElement("div");
        cell.className = "cal-cell";
        if (isBooked) cell.classList.add("booked");
        if (isPast) cell.classList.add("past");
        if (checkIn && cellYmd === checkIn) cell.classList.add("endpoint");
        if (checkOut && cellYmd === checkOut) cell.classList.add("endpoint");
        if (checkIn && checkOut && cellYmd > checkIn && cellYmd < checkOut) cell.classList.add("in-range");
        var dayEl = document.createElement("div");
        dayEl.className = "day";
        dayEl.textContent = dnum;
        cell.appendChild(dayEl);
        if (!isPast && !isBooked) {
          (function (yy) {
            cell.addEventListener("click", function () { handleCellClick(yy); });
          })(cellYmd);
        }
        grid.appendChild(cell);
      }
      return wrap;
    }

    function renderAll() {
      monthsWrap.innerHTML = "";
      var start = startOfMonth(etToday());
      for (var m = 0; m < monthsToShow; m++) {
        var monthDate = new Date(start.getFullYear(), start.getMonth() + m, 1);
        monthsWrap.appendChild(renderMonth(monthDate));
      }
    }

    renderAll();
    fetchAvailability(property.name, endpoint).then(function (ranges) {
      bookedSet = buildBookedSet(ranges);
      if (pendingInitial && rangeIsClear(pendingInitial.ci, pendingInitial.co)) {
        checkIn = pendingInitial.ci;
        checkOut = pendingInitial.co;
      }
      pendingInitial = null;
      renderAll();
      if (checkIn && checkOut) emitChange();
    });

    return {
      reset: function () { checkIn = null; checkOut = null; renderAll(); emitChange(); },
    };
  }

  // Compute the union "all properties booked" set from a per-property availability map.
  function buildAllBookedUnion(availability, propertyNames) {
    var perProp = propertyNames.map(function (name) {
      var ranges = rangesFor(availability, name);
      var s = new Set();
      ranges.forEach(function (r) {
        if (!r || r.length < 2) return;
        var start = parseYmd(r[0]);
        var end = parseYmd(r[1]);
        var d = new Date(start);
        while (d < end) {
          s.add(ymd(d));
          d = addDays(d, 1);
        }
      });
      return s;
    });
    if (perProp.length === 0) return new Set();
    var smallest = perProp.reduce(function (a, b) { return a.size <= b.size ? a : b; });
    var out = new Set();
    smallest.forEach(function (k) {
      if (perProp.every(function (s) { return s.has(k); })) out.add(k);
    });
    return out;
  }

  // Popover-mode union calendar for the homepage. The calendar is hidden by
  // default and is anchored/opened next to a trigger element (one of the two
  // date input boxes). Single-month view with prev/next nav. Black out only
  // nights where ALL properties are booked.
  function makeUnionPopoverCalendar(opts) {
    var container = opts.container;
    var endpoint = opts.endpoint;
    var propertyNames = opts.propertyNames || [];
    var onPick = opts.onPick || function () {};
    var getCheckIn = opts.getCheckIn || function () { return null; };
    var getCheckOut = opts.getCheckOut || function () { return null; };

    var bookedSet = new Set();
    var displayMonth = startOfMonth(etToday());
    var loaded = false;
    var activeField = "checkIn";

    container.innerHTML = "";
    container.classList.add("union-cal-host", "popover-cal");
    container.setAttribute("role", "dialog");
    container.setAttribute("aria-label", "Pick a date");

    var controls = document.createElement("div");
    controls.className = "calendar-controls union-cal-controls";
    var prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "union-cal-nav popover-cal-prev";
    prevBtn.setAttribute("aria-label", "Previous month");
    prevBtn.textContent = "‹";
    var label = document.createElement("div");
    label.className = "calendar-month-label union-cal-month-label";
    var nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "union-cal-nav popover-cal-next";
    nextBtn.setAttribute("aria-label", "Next month");
    nextBtn.textContent = "›";
    controls.appendChild(prevBtn);
    controls.appendChild(label);
    controls.appendChild(nextBtn);
    container.appendChild(controls);

    var monthWrap = document.createElement("div");
    monthWrap.className = "calendar-month union-cal-month";
    container.appendChild(monthWrap);

    var legend = document.createElement("div");
    legend.className = "calendar-legend union-cal-legend";
    legend.innerHTML =
      '<span><span class="swatch" style="background:#1a2418;border:1px solid rgba(255,255,255,0.18)"></span>Open at one or more homes</span>' +
      '<span><span class="swatch" style="background:#0d130d"></span>All 6 homes booked</span>' +
      '<span><span class="swatch" style="background:var(--gold,#C8990A)"></span>Selected</span>';
    container.appendChild(legend);

    function render() {
      label.textContent = displayMonth.toLocaleString("en-US", { month: "long", year: "numeric" });
      monthWrap.innerHTML = "";

      var grid = document.createElement("div");
      grid.className = "calendar-grid";
      monthWrap.appendChild(grid);

      var today = etToday();
      var dows = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
      dows.forEach(function (d) {
        var hd = document.createElement("div");
        hd.className = "cal-dow";
        hd.textContent = d;
        grid.appendChild(hd);
      });

      var first = new Date(displayMonth);
      var firstDow = first.getDay();
      var daysInMonth = new Date(displayMonth.getFullYear(), displayMonth.getMonth() + 1, 0).getDate();
      for (var i = 0; i < firstDow; i++) {
        var empty = document.createElement("div");
        empty.className = "cal-cell empty";
        grid.appendChild(empty);
      }

      var ci = getCheckIn();
      var co = getCheckOut();
      var checkInBoundary = activeField === "checkOut" && ci ? ci : null;

      for (var dnum = 1; dnum <= daysInMonth; dnum++) {
        var cellDate = new Date(displayMonth.getFullYear(), displayMonth.getMonth(), dnum);
        var cellYmd = ymd(cellDate);
        var isPast = cellDate < today;
        var isFullyBooked = bookedSet.has(cellYmd);
        var isBeforeCheckIn = checkInBoundary && cellYmd <= checkInBoundary;
        // For check-OUT mode, "all 6 booked that night" is irrelevant: checkout
        // is a leaving-day, not a sleeping-night. So only disable booked nights
        // when picking check-IN.
        var blocksThisField = activeField === "checkIn" && isFullyBooked;
        var disabled = isPast || blocksThisField || isBeforeCheckIn;
        var cell = document.createElement("div");
        cell.className = "cal-cell union-cell";
        if (blocksThisField) cell.classList.add("booked");
        if (isPast) cell.classList.add("past");
        if (isBeforeCheckIn && !isPast && !isFullyBooked) cell.classList.add("disabled");
        if (ci && cellYmd === ci) cell.classList.add("endpoint");
        if (co && cellYmd === co) cell.classList.add("endpoint");
        if (ci && co && cellYmd > ci && cellYmd < co) cell.classList.add("in-range");
        cell.setAttribute("data-ymd", cellYmd);
        var dayEl = document.createElement("div");
        dayEl.className = "day";
        dayEl.textContent = dnum;
        cell.appendChild(dayEl);
        if (!disabled) {
          (function (yy) {
            cell.addEventListener("click", function () {
              onPick({ field: activeField, date: yy });
            });
          })(cellYmd);
        }
        grid.appendChild(cell);
      }

      var thisMonthStart = startOfMonth(today);
      prevBtn.disabled = displayMonth <= thisMonthStart;
    }

    prevBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      displayMonth = new Date(displayMonth.getFullYear(), displayMonth.getMonth() - 1, 1);
      render();
    });
    nextBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      displayMonth = new Date(displayMonth.getFullYear(), displayMonth.getMonth() + 1, 1);
      render();
    });
    container.addEventListener("click", function (e) { e.stopPropagation(); });
    container.addEventListener("mousedown", function (e) { e.stopPropagation(); });

    render();
    if (endpoint && endpoint.indexOf("@") !== 0) {
      fetch(endpoint, { method: "GET" })
        .then(function (r) { return r.ok ? r.json() : {}; })
        .then(function (avail) {
          bookedSet = buildAllBookedUnion(avail || {}, propertyNames);
          loaded = true;
          render();
          if (typeof opts.onLoaded === "function") opts.onLoaded({ bookedSet: bookedSet, availability: avail });
        })
        .catch(function () { /* keep empty bookedSet */ });
    }

    return {
      setActiveField: function (f) { activeField = f; render(); },
      jumpToMonthOf: function (ymdStr) {
        if (!ymdStr) return;
        var d = parseYmd(ymdStr);
        displayMonth = startOfMonth(d);
        render();
      },
      jumpToToday: function () { displayMonth = startOfMonth(etToday()); render(); },
      rerender: render,
      getBookedSet: function () { return bookedSet; },
      isLoaded: function () { return loaded; },
    };
  }

  window.MVPCalendar = {
    create: makeCalendar,
    createUnionPopover: makeUnionPopoverCalendar,
  };
})();