"""Contrôles de non-régression statiques, sans réseau ni base TrueNAS."""
import ast
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class RegressionSmokeTests(unittest.TestCase):
    def test_backend_python_syntax(self):
        for name in ('server.py', 'school.py', 'school_preferences.py'):
            with self.subTest(file=name):
                source = (ROOT / 'backend' / name).read_text(encoding='utf-8')
                ast.parse(source, filename=name)

    def test_frontend_entrypoints_present(self):
        html = (ROOT / 'index.html').read_text(encoding='utf-8')
        self.assertIn('src/main.js', html)
        self.assertIn('src/school-ui.js', html)
        for name in ('main.js', 'school-ui.js', 'holidays.js', 'contrast.js'):
            with self.subTest(file=name):
                self.assertTrue((ROOT / 'src' / name).is_file())

    def test_no_old_hardcoded_zone_b_import(self):
        main = (ROOT / 'src/main.js').read_text(encoding='utf-8')
        self.assertNotIn('school-zone-b.js', main)
        self.assertNotIn('schoolBreaks', main)
        self.assertNotIn('noSchoolExtra', main)

    def test_dockerfile_includes_python_modules(self):
        dockerfile = (ROOT / 'Dockerfile').read_text(encoding='utf-8')
        for name in ('server.py', 'school.py', 'school_preferences.py'):
            with self.subTest(file=name):
                self.assertRegex(dockerfile, r'COPY\s+backend/' + re.escape(name) + r'\s+')

    def test_package_metadata(self):
        data = json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))
        self.assertIn('build', data.get('scripts', {}))
        self.assertIn('vite', data.get('devDependencies', {}))


if __name__ == '__main__':
    unittest.main()
