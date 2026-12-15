import tawhiri

project = "Tawhiri"
copyright = "2014, " + tawhiri.__author__
version = release = tawhiri.__version__
extensions = [
    "sphinx.ext.autodoc",
    "sphinx.ext.intersphinx",
    "sphinx.ext.mathjax",
    "sphinx.ext.viewcode",
]
exclude_patterns = ["_build"]
html_extra_path = ["openapi.yaml"]
intersphinx_mapping = {"python": ("https://docs.python.org/3", None)}
autoclass_content = "both"
