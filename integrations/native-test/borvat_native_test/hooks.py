app_name = "borvat_native_test"
app_title = "BORVAT isolated native boundary"
app_publisher = "BORVAT"
app_description = "Explicit synthetic integration only; no production receiver"
app_email = ""
app_license = "GPL-3.0"
required_apps = ["surooh_accounting", "surooh_native_guard"]


def _measuring():
    import os
    return (os.getenv("BORVAT_TEST_TIMING") == "1"
            and os.getenv("WMS_TEST_ISOLATED") == "true"
            and os.getenv("SUROOH_NATIVE_INTEGRATION") == "true")


if _measuring():
    before_request = ["borvat_native_test.read_probe.start"]
    after_request = ["borvat_native_test.read_probe.finish"]
    from .grouped_profile import enabled as _grouped_trial
    if _grouped_trial():
        override_whitelisted_methods = {
            "surooh_accounting.native_lab.api.command": "borvat_native_test.grouped_profile.command"
        }
