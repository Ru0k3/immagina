const SHELLS = Object.freeze(["bash", "zsh", "fish"]);

const toShell = (value) => {
  const shell = String(value || "").trim().toLowerCase();
  if (!SHELLS.includes(shell)) {
    throw new Error(`Unsupported shell "${value}". Expected one of: ${SHELLS.join(", ")}.`);
  }
  return shell;
};

const buildBashCompletion = () => `# immagina bash completion
_immagina_completion() {
  local cur prev cmd
  cur="\${COMP_WORDS[COMP_CWORD]}"
  prev="\${COMP_WORDS[COMP_CWORD-1]}"
  cmd="\${COMP_WORDS[1]}"

  if [[ \${COMP_CWORD} -eq 1 ]]; then
    COMPREPLY=( $(compgen -W "generate generate-many presets trace doctor completion help" -- "$cur") )
    return 0
  fi

  case "$cmd" in
    generate)
      COMPREPLY=( $(compgen -W "--prompt --model-preset --size-preset --output --no-provenance --dry-run --json --help -p -o -h" -- "$cur") )
      ;;
    generate-many)
      COMPREPLY=( $(compgen -W "--prompt --model-preset --size-preset --count --out-dir --name --no-provenance --dry-run --json --help -p -n -h" -- "$cur") )
      ;;
    trace)
      COMPREPLY=( $(compgen -W "--json --help -h" -- "$cur") )
      ;;
    doctor)
      COMPREPLY=( $(compgen -W "--json --help -h" -- "$cur") )
      ;;
    presets)
      if [[ \${COMP_CWORD} -eq 2 ]]; then
        COMPREPLY=( $(compgen -W "list show" -- "$cur") )
      else
        COMPREPLY=( $(compgen -W "--help -h --json --kind --name" -- "$cur") )
      fi
      ;;
    completion)
      if [[ \${COMP_CWORD} -eq 2 ]]; then
        COMPREPLY=( $(compgen -W "bash zsh fish" -- "$cur") )
      else
        COMPREPLY=( $(compgen -W "--help -h" -- "$cur") )
      fi
      ;;
  esac
}

complete -F _immagina_completion immagina
`;

const buildZshCompletion = () => `#compdef immagina

_immagina() {
  local -a commands
  commands=(
    "generate:Generate one image"
    "generate-many:Generate multiple images"
    "presets:List and inspect available presets"
    "trace:Lookup generation inputs by file hash"
    "doctor:Run environment and filesystem checks"
    "completion:Print shell completion script"
  )

  _arguments \
    "1:command:->cmds" \
    "*::arg:->args"

  case $state in
    cmds)
      _describe "immagina command" commands
      ;;
    args)
      case $words[2] in
        generate)
          _arguments "--prompt[Prompt text]" "--model-preset[Model preset name]" "--size-preset[Size preset name]" "--output[Output image file path]" "--no-provenance[Disable provenance writes]" "--dry-run[Validate without provider call]" "--json[Machine-readable output]"
          ;;
        generate-many)
          _arguments "--prompt[Prompt text]" "--model-preset[Model preset name]" "--size-preset[Size preset name]" "--count[Number of images]" "--out-dir[Base output folder]" "--name[Run name]" "--no-provenance[Disable provenance writes]" "--dry-run[Validate without provider call]" "--json[Machine-readable output]"
          ;;
        trace)
          _arguments "--json[Machine-readable output]" "1:file path:_files"
          ;;
        doctor)
          _arguments "--json[Machine-readable output]"
          ;;
        presets)
          if [[ "$words[3]" == "show" ]]; then
            _arguments "--kind[Preset kind]:kind:(model size)" "--name[Preset name]" "--json[Machine-readable output]"
          else
            _arguments "1:action:(list show)" "--json[Machine-readable output]"
          fi
          ;;
        completion)
          _arguments "1:shell:(bash zsh fish)"
          ;;
      esac
      ;;
  esac
}

_immagina "$@"
`;

const buildFishCompletion = () => `# immagina fish completion
complete -c immagina -f -n "__fish_use_subcommand" -a "generate" -d "Generate one image"
complete -c immagina -f -n "__fish_use_subcommand" -a "generate-many" -d "Generate multiple images"
complete -c immagina -f -n "__fish_use_subcommand" -a "presets" -d "List and inspect available presets"
complete -c immagina -f -n "__fish_use_subcommand" -a "trace" -d "Lookup generation inputs by file hash"
complete -c immagina -f -n "__fish_use_subcommand" -a "doctor" -d "Run environment and filesystem checks"
complete -c immagina -f -n "__fish_use_subcommand" -a "completion" -d "Print shell completion script"

complete -c immagina -n "__fish_seen_subcommand_from completion" -a "bash zsh fish"
`;

const renderForShell = (shell) => {
  if (shell === "bash") return buildBashCompletion();
  if (shell === "zsh") return buildZshCompletion();
  if (shell === "fish") return buildFishCompletion();
  throw new Error(`Unhandled shell "${shell}"`);
};

export const registerCompletionCommand = ({ program }) => {
  program
    .command("completion")
    .description("Print shell completion script")
    .argument("<shell>", "Target shell (bash, zsh, fish)")
    .action((shell) => {
      const normalizedShell = toShell(shell);
      const script = renderForShell(normalizedShell);
      process.stdout.write(script);
    });
};
