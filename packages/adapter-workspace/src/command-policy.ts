export type CommandRisk = {
  level: "standard" | "network" | "destructive";
  warning?: string;
};

const NETWORK_CLIENTS = new Set([
  "curl", "wget", "ssh", "scp", "sftp", "ftp", "telnet", "nc", "ncat", "socat"
]);
const SHELLS = new Set([
  "sh", "bash", "zsh", "dash", "ksh", "fish", "cmd", "powershell", "pwsh", "nu"
]);
const COMMAND_WRAPPERS = new Set([
  "env", "xargs", "timeout", "nohup", "sudo", "doas", "osascript", "wscript", "cscript"
]);
const DESTRUCTIVE_EXECUTABLES = new Set([
  "rm", "rmdir", "del", "erase", "unlink", "shred", "truncate", "dd"
]);

export function evaluateCommandPolicy(command: string, args: string[]): CommandRisk {
  const executable = normalizeExecutable(command);
  const subcommand = args[0]?.toLowerCase();
  if (SHELLS.has(executable)) {
    throw new Error("Shell interpreters are disabled. Run the intended executable directly instead.");
  }
  if (COMMAND_WRAPPERS.has(executable)) {
    throw new Error(`${command} is disabled because it can launch a second, unreviewed command.`);
  }
  rejectInlineCode(executable, args);
  const remoteUrl = hasRemoteUrl(args);
  const network = NETWORK_CLIENTS.has(executable)
    || remoteUrl
    || isNetworkedPackageOperation(executable, subcommand)
    || isNetworkedGitOperation(executable, subcommand);

  if (isDestructive(executable, args)) {
    return {
      level: "destructive",
      warning: "This command can remove, replace, or discard workspace data. Review every argument before approving it."
    };
  }
  if (network) {
    return {
      level: "network",
      warning: "This command can contact external services or install, download, publish, or transfer data. Review the destination and every argument before approving it.",
    };
  }
  return { level: "standard" };
}

function normalizeExecutable(command: string): string {
  return command.toLowerCase().replace(/\.(?:exe|cmd|bat)$/i, "");
}

const scriptRuntimes = new Map([
  ["node", new Set(["-e", "--eval", "-p", "--print"])],
  ["python", new Set(["-c"])],
  ["python3", new Set(["-c"])],
  ["py", new Set(["-c"])],
  ["ruby", new Set(["-e"])],
  ["perl", new Set(["-e"])],
  ["php", new Set(["-r"])]
]);

// Share the existing runtime inventory with the independent validation tool.
// This is a planning check. It never authorizes execution.
export function isScriptRuntime(program: string) {
  return scriptRuntimes.has(normalizeExecutable(program));
}

function rejectInlineCode(executable: string, args: string[]): void {
  const flags = scriptRuntimes.get(executable);
  if (flags && args.some((argument) => flags.has(argument.toLowerCase()))) {
    throw new Error("Inline code execution is disabled. Run a reviewed workspace script instead.");
  }
}

function hasRemoteUrl(args: string[]): boolean {
  let remote = false;
  for (const argument of args) {
    const matches = argument.matchAll(/https?:\/\/[^\s"']+/gi);
    for (const match of matches) {
      try {
        const hostname = new URL(match[0]).hostname.toLowerCase();
        if (new URL(match[0]).username || new URL(match[0]).password)
          throw new Error("Credentials embedded in command URLs are not allowed.");
        if (!["localhost", "127.0.0.1", "::1"].includes(hostname)) remote = true;
      } catch (error) { if (error instanceof Error && /Credentials embedded/.test(error.message)) throw error; }
    }
  }
  return remote;
}

function isNetworkedPackageOperation(executable: string, subcommand: string | undefined): boolean {
  if (executable === "npx") return true;
  const networked = new Set(["install", "add", "update", "upgrade", "publish", "exec", "dlx", "x"]);
  return ["npm", "pnpm", "yarn", "bun"].includes(executable)
    && (networked.has(subcommand ?? "") || (executable === "yarn" && !subcommand));
}

function isNetworkedGitOperation(executable: string, subcommand: string | undefined): boolean {
  return executable === "git" && ["clone", "fetch", "pull", "push", "ls-remote", "submodule"].includes(subcommand ?? "");
}

function isDestructive(executable: string, args: string[]): boolean {
  if (DESTRUCTIVE_EXECUTABLES.has(executable)) return true;
  if (executable === "find" && args.some((argument) => ["-delete", "-exec", "-execdir"].includes(argument))) {
    return true;
  }
  if (["npm", "pnpm", "yarn", "bun"].includes(executable) && ["remove", "uninstall"].includes(args[0]?.toLowerCase() ?? "")) {
    return true;
  }
  if (executable !== "git") return false;
  const subcommand = args[0]?.toLowerCase();
  if (["clean", "restore"].includes(subcommand ?? "")) return true;
  if (subcommand === "reset" && args.some((argument) => ["--hard", "--merge", "--keep"].includes(argument))) return true;
  if (subcommand === "checkout" && args.some((argument) => argument === "--" || argument === "-f" || argument === "--force")) return true;
  if (subcommand === "branch" && args.some((argument) => argument === "-d" || argument === "-D")) return true;
  if (subcommand === "stash" && ["drop", "clear"].includes(args[1]?.toLowerCase() ?? "")) return true;
  return subcommand === "worktree" && args[1]?.toLowerCase() === "remove";
}
