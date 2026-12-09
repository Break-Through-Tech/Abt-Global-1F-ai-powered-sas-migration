"""python -m webapp [--host 127.0.0.1] [--port 8000] [--reload]"""

import argparse

import uvicorn


def main() -> None:
    parser = argparse.ArgumentParser(description="Serve the SAS Migration Studio web interface.")
    # Local only by default: the server can start agent runs, which use your API key.
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--reload", action="store_true", help="restart on code changes (development)")
    args = parser.parse_args()
    print(f"SAS Migration Studio: http://{args.host}:{args.port}  (API docs at /api/docs)")
    uvicorn.run("webapp.app:app", host=args.host, port=args.port, reload=args.reload)


if __name__ == "__main__":
    main()
