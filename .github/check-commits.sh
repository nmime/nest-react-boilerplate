#!/bin/sh
# Conventional commit subjects, no co-author or sign-off trailers, branches named <type>/<short-name>.
# Usage: check-commits.sh <base> <head> <branch>
set -eu
types='build|chore|ci|docs|feat|fix|hotfix|perf|refactor|release|revert|style|test'
case $3 in dependabot/*) exit 0 ;; esac

failed=0
report() {
  [ -z "$2" ] && return
  printf '%s:\n%s\n' "$1" "$2"
  failed=1
}

branch=$(echo "$3" | grep -Ev "^($types)/[a-z0-9][a-z0-9._-]*$" || true)
subjects=$(git log --no-merges --format='%h %s' "$1..$2" | grep -Ev "^[0-9a-f]+ ($types)(\([^)]+\))?!?: [^ ]" || true)
trailers=$(git log --format='%B' "$1..$2" | grep -Ei '^((co-authored|signed-off)-by:|[^a-z]*generated with )' || true)
report 'Name the branch <type>/<short-name>' "$branch"
report 'Write the subject as <type>(<scope>): <what changed>' "$subjects"
report 'Remove these lines from the commit messages' "$trailers"
exit $failed
