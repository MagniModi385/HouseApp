"""Print the packages the backend needs, one per line, for the Docker build.

Reading them from pyproject.toml lets the build install the packages in a layer of their own, so
a change to the app code does not download them all again. Set INSTALL_DEV=true for the test tools.
"""

import os
import tomllib

with open("pyproject.toml", "rb") as f:
    project = tomllib.load(f)["project"]

deps = list(project["dependencies"])
if os.environ.get("INSTALL_DEV") == "true":
    deps += project["optional-dependencies"]["dev"]
print("\n".join(deps))
