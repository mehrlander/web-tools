# hook_strings.py for a hook that prints from the shell, where starting Python
# would add 10 ms.
#   wording <strings file> <key> [blank=value ...]
# prints the text with its blanks filled, or nothing, and fails, where the file
# lacks the key. It reads one line, so a shell hook's text holds no line break.
wording() {
  local row= pair field='"([^"]|"")*"|[^",]*'
  while IFS= read -r row; do [[ $row == "$2,"* ]] && break; done 2>/dev/null <"${BASH_SOURCE[0]%/*}/$1"
  [[ $row =~ ^$2,($field),(.*)$ ]] || return 1
  row=${BASH_REMATCH[3]}
  case $row in \"*) row=${row#\"}; row=${row%\"}; row=${row//\"\"/\"} ;; esac
  for pair in "${@:3}"; do row=${row//"{${pair%%=*}}"/"${pair#*=}"}; done
  printf '%s\n' "$row"
}
