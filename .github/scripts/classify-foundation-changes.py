import os
import re
import subprocess


DOCUMENTATION_FILES = {
    b"docs/external-providers.md",
    b"docs/functional-overview.md",
    b"docs/lot7-functional-specification.md",
    b"docs/roadmap.md",
    b"docs/technical-overview.md",
    b"docs/validation.md",
}


def git(*args):
    return subprocess.run(
        ["git", *args], check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE
    ).stdout


def compare_range():
    base = os.environ.get("DIFF_BASE", "")
    head = os.environ.get("DIFF_HEAD", "")
    for revision in (base, head):
        if not re.fullmatch(r"[a-f0-9]{40}", revision) or revision == "0" * 40:
            raise ValueError("A valid comparison commit is unavailable.")

    if git("rev-parse", "HEAD").strip() != head.encode("ascii"):
        raise ValueError("The checkout does not match the event commit.")

    event = os.environ.get("GITHUB_EVENT_NAME")
    if event == "pull_request":
        parents = git("rev-list", "--parents", "-n", "1", head).split()
        expected = [head, base, os.environ.get("PR_HEAD", "")]
        if parents != [commit.encode("ascii") for commit in expected]:
            raise ValueError("The PR merge commit does not match the event parents.")
    elif event == "push":
        git("merge-base", "--is-ancestor", base, head)
    else:
        raise ValueError("The event does not support documentation-only validation.")

    return base, head


def documentation_only(changes):
    if not changes or not changes.endswith(b"\0"):
        return False

    # With rename detection off, both sides of any rename are checked separately.
    entries = iter(changes[:-1].split(b"\0"))
    for metadata, path in zip(entries, entries, strict=True):
        old_mode, new_mode, _, _, status = metadata.split()
        if path not in DOCUMENTATION_FILES or status not in (b"A", b"D", b"M"):
            return False
        if old_mode not in (b":000000", b":100644"):
            return False
        if new_mode not in (b"000000", b"100644"):
            return False
    return True


def main():
    try:
        base, head = compare_range()
        changes = git(
            "diff", "--raw", "-z", "--no-renames", "--no-ext-diff",
            "--no-textconv", "--ignore-submodules=none", base, head, "--",
        )
        if not documentation_only(changes):
            print("Full validation required for this change set.")
            return
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        print(
            "Full validation required because the diff could not be classified "
            f"({type(error).__name__})."
        )
        return

    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
        output.write("docs_only=true\n")
    print("Documentation-only changes confirmed.")


if __name__ == "__main__":
    main()
