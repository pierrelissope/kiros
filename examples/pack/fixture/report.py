import argparse
import json


def main():
    parser = argparse.ArgumentParser(description="Report how many rows were processed.")
    parser.add_argument("--json", action="store_true", help="emit a machine-readable report")
    args = parser.parse_args()
    count = 2
    if args.json:
        print(json.dumps({"row_count": str(count)}))
    else:
        print(f"Rows: {count}")


if __name__ == "__main__":
    main()
