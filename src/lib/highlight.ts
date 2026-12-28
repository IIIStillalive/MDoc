import type { LanguageFn } from "highlight.js";
import powershell from "highlight.js/lib/languages/powershell";
import { common } from "lowlight";

// Extend the grammars so strings and comments keep their native highlighting.
function withCommands(base: LanguageFn): LanguageFn {
  return (hljs) => {
    const language = base(hljs);
    language.contains.unshift(
      {
        scope: "command",
        match: /(?<![\w.-])(?:docker(?:[ \t]+compose|-compose)?|git|pnpm|npm|npx|yarn|cargo|rustup|python3?|pip3?|node|kubectl|curl|uv|pwsh)(?=[ \t]|$)/,
        relevance: 0,
      },
      {
        scope: "option",
        match: /(?<!\S)--?[a-zA-Z][\w-]*/,
        relevance: 0,
      },
      {
        scope: "path",
        match: /(?<!\S)(?:[\w.-]*[\\/][\w./\\-]+|[\w-]*\.[a-zA-Z][\w.-]*)(?=\s|$)/,
        relevance: 0,
      },
    );
    return language;
  };
}

export const languages = {
  ...common,
  powershell: withCommands(powershell),
  bash: withCommands(common.bash),
  shell: withCommands(common.shell),
};
