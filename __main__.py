"""Run AXIOMA from the unpacked directory or straight from the ZIP."""
import runpy

if __name__ == "__main__":
    runpy.run_module("axioma", run_name="__main__")
