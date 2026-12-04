import os
import unittest
from unittest.mock import patch
import uuid

import app


@unittest.skipUnless(os.name == "nt", "Windows registry required")
class AutostartTest(unittest.TestCase):
    def test_enable_disable_in_isolated_key(self):
        import winreg
        key = "Software\\VideoStudioTest-" + uuid.uuid4().hex
        with patch.object(app, "AUTOSTART_KEY", key):
            try:
                self.assertFalse(app.autostart())
                self.assertTrue(app.autostart(True))
                self.assertTrue(app.autostart())
                with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key) as handle:
                    self.assertEqual(winreg.QueryValueEx(handle, app.AUTOSTART_NAME),
                                     (app.AUTOSTART_COMMAND, winreg.REG_SZ))
                self.assertFalse(app.autostart(False))
                self.assertFalse(app.autostart(False))
            finally:
                try:
                    winreg.DeleteKey(winreg.HKEY_CURRENT_USER, key)
                except FileNotFoundError:
                    pass
