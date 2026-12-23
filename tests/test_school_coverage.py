import io
import sqlite3
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import school


def event(uid="vac-1", start="20261219", end="20270104", summary="Vacances de Noel"):
    return "\r\n".join(("BEGIN:VCALENDAR", "BEGIN:VEVENT", f"UID:{uid}",
                         f"DTSTART;VALUE=DATE:{start}", f"DTEND;VALUE=DATE:{end}",
                         f"SUMMARY:{summary}", "END:VEVENT", "END:VCALENDAR", ""))


class SchoolCoverageTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        school.init_school(self.db)

    def tearDown(self):
        self.db.close()

    def test_default_config_and_updates(self):
        self.assertEqual(school.config(self.db), {"zone": "B", "auto": True})
        self.assertEqual(school.set_config(self.db, {"zone": "C", "auto": False}),
                         {"zone": "C", "auto": False})
        self.assertEqual(school.set_config(self.db, {}), {"zone": "C", "auto": False})

    def test_invalid_config_is_rejected(self):
        for value in (None, [], "B"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                school.set_config(self.db, value)
        for data in ({"zone": "D"}, {"auto": 1}, {"auto": "false"}):
            with self.subTest(data=data), self.assertRaises(ValueError):
                school.set_config(self.db, data)

    def test_date_validation(self):
        self.assertEqual(school.valid_date("2026-12-21").isoformat(), "2026-12-21")
        for value in (None, 20261221, "21/12/2026", "2026-02-30"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                school.valid_date(value)

    def test_parse_ics_exclusive_end_and_stable_identifier(self):
        result = school.parse_ics(event(), "B")
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0][1:], ("B", "Vacances de Noel", "2026-12-19", "2027-01-04", "official"))
        self.assertEqual(result[0][0], school.parse_ics(event(), "B")[0][0])
        self.assertNotEqual(result[0][0], school.parse_ics(event(), "A")[0][0])

    def test_parse_ics_folded_lines_and_escaped_comma(self):
        source = event(summary="Vacances\\, de\\nNoel")
        source = source.replace("SUMMARY:Vacances", "SUMMARY:Vaca\r\n nces")
        result = school.parse_ics(source, "A")
        self.assertEqual(result[0][2], "Vacances, de Noel")

    def test_parse_ics_rejects_invalid_and_excessive_intervals(self):
        for source in ("", event(start="20260230"), event(start="20270104", end="20261219"),
                       event(start="20260101", end="20261231")):
            with self.subTest(source=source[:50]), self.assertRaises(ValueError):
                school.parse_ics(source, "B")

    def test_parse_ics_ignores_teacher_only_events(self):
        source = event(uid="teachers", summary="Prerentree enseignants")
        source += "\r\n" + event(uid="pupils", summary="Vacances d'hiver")
        result = school.parse_ics(source, "B")
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0][2], "Vacances d'hiver")

    def test_manual_period_create_list_and_update(self):
        created = school.add_manual(self.db, {"zone": "B", "label": "  Conges  ",
                            "start": "2026-12-19", "end": "2027-01-04"})
        self.assertEqual(created["label"], "Conges")
        self.assertEqual(created["source"], "manual")
        self.assertEqual(len(school.periods(self.db, "B")), 1)
        self.assertEqual(school.update_manual(self.db, created["id"], {"label": "Nouvelle periode", "zone": "A"}), {"ok": True})
        self.assertEqual(school.periods(self.db, "B"), [])
        self.assertEqual(school.periods(self.db, "A")[0]["label"], "Nouvelle periode")

    def test_manual_period_invalid_inputs(self):
        valid = {"zone": "B", "label": "Vacances", "start": "2026-12-19", "end": "2027-01-04"}
        for value in (None, [], "texte"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                school.add_manual(self.db, value)
        for change in ({"zone": "D"}, {"label": " "}, {"end": "2026-12-19"}, {"start": "2027-01-04"}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                school.add_manual(self.db, {**valid, **change})
        created = school.add_manual(self.db, valid)
        for ident, change in (("official-1", {}), ("manual_missing", {}),
                              (created["id"], {"zone": "D"}),
                              (created["id"], {"end": "2026-12-19"}),
                              (created["id"], {"label": " "})):
            with self.subTest(ident=ident, change=change), self.assertRaises(ValueError):
                school.update_manual(self.db, ident, change)

    def test_invalid_zone_queries(self):
        for operation in (lambda: school.periods(self.db, "D"), lambda: school.sync(self.db, "D")):
            with self.assertRaises(ValueError):
                operation()

    def test_sync_updates_official_without_removing_manual(self):
        manual = school.add_manual(self.db, {"zone": "B", "label": "Personnel", "start": "2026-12-01", "end": "2026-12-02"})
        class Response:
            def __enter__(self): return self
            def __exit__(self, *args): return False
            def read(self, size): return event().encode()
        with patch.object(school, "urlopen", return_value=Response()) as mocked:
            result = school.sync(self.db, "B")
        self.assertEqual(result["count"], 1)
        self.assertEqual(result["zone"], "B")
        self.assertEqual(len(school.periods(self.db, "B")), 2)
        self.assertIn("B", school.status(self.db))
        self.assertTrue(any(p["id"] == manual["id"] for p in school.periods(self.db, "B")))
        self.assertEqual(mocked.call_args.kwargs["timeout"], 15)

    def test_invalid_remote_feed_does_not_delete_previous_periods(self):
        class Response:
            def __enter__(self): return self
            def __exit__(self, *args): return False
            def read(self, size): return b"not an ics file"
        self.db.execute("INSERT INTO school_periods VALUES (?,?,?,?,?,?)", ("old", "B", "Ancien", "2026-01-01", "2026-01-02", "official"))
        with patch.object(school, "urlopen", return_value=Response()), self.assertRaises(ValueError):
            school.sync(self.db, "B")
        self.assertEqual(school.periods(self.db, "B")[0]["id"], "old")
        self.assertEqual(school.status(self.db), {})

    def test_remote_feed_size_limit(self):
        class Response:
            def __enter__(self): return self
            def __exit__(self, *args): return False
            def read(self, size): return b"x" * 2_000_001
        with patch.object(school, "urlopen", return_value=Response()), self.assertRaisesRegex(ValueError, "volumineux"):
            school.sync(self.db, "A")


if __name__ == "__main__":
    unittest.main()
