#!/usr/bin/env bash
# Looks for a hidden character in the environment files before an update builds anything (docs/deploy.md, "Updating").
#
# Typing a setting on a Hebrew keyboard can leave an invisible direction mark before it, a Windows editor leaves a carriage return at the end of
# every line or a byte-order mark at the start of the file, and none of them can be seen. The first certificate of the first server was refused for
# one of these in ACME_EMAIL. Every value of these files is plain ASCII, so a line that has any other byte is refused; a comment may say anything.
#
# The files hold secrets, so nothing past the "=" is ever printed: the answer is the file, the line and the name of the setting, with every
# character of the name that is not a letter, a digit or an underscore shown as "?" (the mark can sit in the name too).
#
# It is written in bash itself, with no grep, sed or awk: on Windows, Git's own versions of those drop the carriage return of a line as they read
# it, and a check that cannot see the character it looks for is worse than none.
#
#   bash deploy/check-env.sh                 the two files of this folder, stack.env and api.env
#   bash deploy/check-env.sh <file> ...      the files it is given (the tests use this)
set -u

# The C locale makes the range below a range of bytes, so every byte of a multi-byte character is outside it.
export LC_ALL=C

if [ "$#" -eq 0 ]; then
  cd "$(dirname "$0")"
  set -- stack.env api.env
fi

bad=0
named=0
for file in "$@"; do
  if [ ! -f "$file" ]; then
    echo "$file: the file is missing" >&2
    bad=1
    continue
  fi

  number=0
  # The last line counts even when it has no newline at its end.
  while IFS= read -r line || [ -n "$line" ]; do
    number=$((number + 1))

    # A comment, and a line with nothing but white space, may hold anything.
    start="${line#"${line%%[![:space:]]*}"}"
    case "$start" in '' | '#'*) continue ;; esac

    case "$line" in
      *[!\ -~]*)
        case "$line" in
          *=*)
            name="${line%%=*}"
            name="${name//[!A-Za-z0-9_]/?}"
            name="${name:0:64}"
            ;;
          *) name="(a line with no setting name)" ;;
        esac
        printf '%s:%d: %s\n' "$file" "$number" "$name" >&2
        bad=1
        named=1
        ;;
    esac
  done < "$file"
done

if [ "$bad" -ne 0 ]; then
  {
    if [ "$named" -eq 1 ]; then
      echo "== A line above holds a character that is not plain ASCII (a hidden direction mark, a tab, a carriage return or a byte-order mark)."
      echo "== Type the setting again on the server, in the black window, and run this again. Nothing was built."
    else
      echo "== A file is missing. Nothing was built."
    fi
  } >&2
  exit 1
fi
exit 0
