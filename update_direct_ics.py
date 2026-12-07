"""Direct-booking calendar files for VRBO and Airbnb to import (built 2026-10-09 after the MacCauley double
booking: a website booking never reached the platform calendars).

For each of the six houses, writes ical/direct_<house>.ics holding every live Direct reservation on
mvp_bookings Sheet1 (platform starts with DIRECT, not cancelled, checkout today or later) as an all-day
busy block. SUMMARY is "Not available" -- never a guest name, never a note about a moved reservation.
Each VRBO listing and each Airbnb listing imports its house's file (one-time setup 2026-10-09; VRBO: Calendar
-> Settings -> Availability -> Calendar sync; Airbnb: availability settings -> Connect another calendar).
Until 2026-11-18 publish_availability.py published all six from a timed job; no job runs it now.

Since 2026-12-05 the booking job's site_calendar.py (mvp-rentals Data/) loads this file and calls read_rows()
-> events_by_house() -> write_house() for each home it publishes, right after availability.json is pushed,
until that home's file is on GitHub. Output is deterministic, so an unchanged calendar makes no commit."""
import os, sys
from datetime import date, datetime
sys.path.insert(0, r"H:/Claude/.claude/scripts")

REPO = r"H:/Claude/git/mvp-rentals-website"
OUT_DIR = os.path.join(REPO, "ical")
HOUSES = ["trails", "pound", "milton", "maccauley", "wylie", "petrarch"]
RANGES = ["Sheet1!4:100000"]   # the header row (4) and every row under it, whole rows
# Each column is found by its header NAME. COLS = one row as events_by_house takes it, in this order.
COLS = ["Platform", "Reservation ID", "Property", "Check-In Date", "Check-Out Date"]
CANCELLED = "Cancelled Date"

class HeaderMissing(KeyError):
    def __str__(self): return str(self.args[0]) if self.args else "header missing"

def col_idx(header, name):
    """0-based place of the column whose header (Sheet1 row 4) is `name`. Not there, or there more than once:
    stops with an error that names it. Never a fixed place and never a fallback (Will 2026-11-04)."""
    hits = [i for i, h in enumerate(header) if str(h).strip() == name]
    if len(hits) != 1:
        raise HeaderMissing('column "%s" %s in the header row (row 4) of Sheet1'
                            % (name, "appears %d times" % len(hits) if hits else "not found"))
    return hits[0]

def parse_date(s):
    s = (s or "").strip()
    for fmt in ("%m/%d/%Y", "%m/%d/%y", "%Y-%m-%d"):
        try: return datetime.strptime(s, fmt).date()
        except Exception: pass
    return None

def ics(house, events):
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MVP Rentals//direct bookings//EN", "CALSCALE:GREGORIAN",
             "METHOD:PUBLISH", f"X-WR-CALNAME:MVP direct bookings - {house}"]
    for rid, ci, co in sorted(events, key=lambda e: e[1]):
        lines += ["BEGIN:VEVENT", f"UID:{rid.lower().replace(' ', '')}@mvprentals.direct",
                  f"DTSTAMP:{ci.strftime('%Y%m%d')}T000000Z",
                  f"DTSTART;VALUE=DATE:{ci.strftime('%Y%m%d')}", f"DTEND;VALUE=DATE:{co.strftime('%Y%m%d')}",
                  "SUMMARY:Not available", "TRANSP:OPAQUE", "END:VEVENT"]
    lines.append("END:VCALENDAR")
    return "\r\n".join(lines) + "\r\n"

def read_rows(svc=None):
    """Sheet1 rows under the header row: [platform, reservation ID, property, check-in, check-out] (COLS) and
    [cancelled] (CANCELLED) for each row, every column found by its header name."""
    if svc is None:
        from mvp_sheets_auth import get_sheets_service
        svc = get_sheets_service()
    from mvp_sheets_auth import MVP_BOOKINGS_SHEET_ID
    res = svc.spreadsheets().values().batchGet(spreadsheetId=MVP_BOOKINGS_SHEET_ID, ranges=RANGES).execute()
    vals = res["valueRanges"][0].get("values", [])
    header = vals[0] if vals else []
    at, c = [col_idx(header, n) for n in COLS], col_idx(header, CANCELLED)
    cell = lambda r, i: r[i] if i < len(r) else ""
    return [[cell(r, i) for i in at] for r in vals[1:]], [[cell(r, c)] for r in vals[1:]]

def events_by_house(rows, au, today, warn=print):
    """{house: [(rid, check-in, check-out), ...]} for every live Direct row, and the count of unknown houses."""
    by = {h: [] for h in HOUSES}; skipped = 0
    for i, r in enumerate(rows):
        r = list(r) + [""] * (5 - len(r))
        platform, rid, prop, ci, co = (str(x).strip() for x in r[:5])
        if not platform.upper().startswith("DIRECT"): continue
        if i < len(au) and au[i] and str(au[i][0]).strip(): continue
        ci, co = parse_date(ci), parse_date(co)
        if not ci or not co or co <= ci or co < today: continue
        key = prop.lower().replace(" ", "")
        if key not in by: skipped += 1; warn(f"[warn] unknown house '{prop}' on {rid}"); continue
        by[key].append((rid, ci, co))
    return by, skipped

def write_house(house, events, out_dir):
    """Write <out_dir>/direct_<house>.ics; True if the file changed, False if it already held exactly this.
    out_dir has no default: a caller working on a copy of the site never writes the real one by accident."""
    os.makedirs(out_dir, exist_ok=True)
    p = os.path.join(out_dir, f"direct_{house}.ics")
    body = ics(house, events)
    old = open(p, encoding="utf-8", newline="").read() if os.path.exists(p) else None
    if old == body:
        return False
    with open(p, "w", encoding="utf-8", newline="") as f: f.write(body)
    return True

def main():
    rows, au = read_rows()
    by, _ = events_by_house(rows, au, date.today())
    for h in HOUSES:
        write_house(h, by[h], OUT_DIR)
    total = sum(len(v) for v in by.values())
    print(f"[ok] ical/: {total} live direct bookings -> " + ", ".join(f"{h} {len(by[h])}" for h in HOUSES))
    return 0

if __name__ == "__main__":
    sys.exit(main())
