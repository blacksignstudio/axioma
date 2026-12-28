"""Start the MCP server from any directory. Run with python -B /absolute/path/to/agent_stdio.py."""
from axioma import Axioma
from axioma.agent import serve

if __name__ == "__main__":
    serve(Axioma())
