import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import MarkdownViewer from ".";
import { dollarMath } from "./math-delimiters";

vi.mock("@/features/theme/components/theme-context", () => ({
  useTheme: () => ({ currentThemeType: "light", fontSize: "16px" }),
}));

const tex = String.raw;

describe("dollarMath", () => {
  it.each([
    ["inline math", tex`so \(x_1\) is`, "so $$ x_1 $$ is"],
    ["inline math over two lines", "\\(a\n+ b\\)", "$$ a + b $$"],
    ["a dollar sign inside math", tex`\(\$5\)`, tex`$$ \$5 $$`],
    ["display math", "\\[\nx\n\\]\nend", "$$\nx\n$$\nend"],
    ["display math on one line", tex`\[ x \]`, "$$\nx\n$$"],
    ["display math in a sentence", tex`so \[x\] then`, "so \n$$\nx\n$$\n then"],
    [
      "display math in a list",
      "2. \\[\nx\n+ y\n\\]",
      "2. $$\n   x\n   + y\n   $$",
    ],
    ["display math in a quote", "> \\[ a\n> + b \\]", "> $$\n> a\n> + b\n> $$"],
    ["display math in a table", tex`| \[y\] | 1 |`, "| $$ y $$ | 1 |"],
    [
      "a line break with spacing",
      tex`\[a \\[4pt] b\]`,
      "$$\na \\\\[4pt] b\n$$",
    ],
    ["Windows line endings", "\\[\r\nx\r\n\\]\r\nend", "$$\nx\n$$\r\nend"],
    [
      "math after code",
      "```\n\\(a\\)\n```\n\\(b\\)",
      "```\n\\(a\\)\n```\n$$ b $$",
    ],
    [
      "math after a lone backtick",
      "a ` b\n\n\\(y\\) ` c",
      "a ` b\n\n$$ y $$ ` c",
    ],
  ])("converts %s", (_name, content, expected) => {
    expect(dollarMath(content)).toBe(expected);
  });

  it.each([
    ["dollar math", "$x$ and $$y$$"],
    ["a fence", "```tex\n\\[ x \\]\n```"],
    ["a fence in a list", "- ```\n  \\(x\\)\n  ```"],
    ["a fence that is still streaming", "```\n\\(x\\)"],
    ["a tilde fence holding backticks", "~~~\n```\n\\(x\\)\n~~~"],
    [
      "inline code",
      tex`\`\(x\)\` and \`\`a \` \[b\]\`\``.replaceAll("\\`", "`"),
    ],
    ["math that is still streaming", tex`The sum \[ x + `],
    ["escaped backslashes", tex`\\(x\\)`],
    ["escaped brackets around links", tex`\[a\](/b) [\[1\]](/c)`],
    ["delimiters in different paragraphs", "\\(a\n\nb\\)"],
    ["empty delimiters", tex`\(\) \[ \]`],
  ])("leaves %s alone", (_name, content) => {
    expect(dollarMath(content)).toBe(content);
  });
});

describe("rendered LaTeX delimiters", () => {
  const view = (content: string) =>
    render(
      <TooltipProvider>
        <MarkdownViewer content={content} />
      </TooltipProvider>,
    ).container;

  it("formats a system of equations and the inline math around it", () => {
    const container = view(tex`Solve for \(x_1\):

\[ \begin{cases} x_1 \;+\; 2x_2 = 3 \\
+ x_1 = 1 \end{cases} \]

Show your work.`);
    expect(container.querySelectorAll(".katex")).toHaveLength(2);
    expect(container.querySelectorAll(".katex-display")).toHaveLength(1);
    expect(container.querySelector(".katex-error")).toBeNull();
    expect(container).not.toHaveTextContent("begin{cases}");
    expect(container).toHaveTextContent("Show your work.");
  });

  it("keeps a numbered list together around display math", () => {
    const container = view("1. One\n2. \\[\nx\n+ y\n\\]\n3. Three");
    expect(container.querySelectorAll("ol")).toHaveLength(1);
    expect(container.querySelectorAll("ol > li")).toHaveLength(3);
    expect(container.querySelector("li .katex-display")).not.toBeNull();
  });

  it("applies the math trust policy", () => {
    const container = view(tex`\(\href{https://example.test}{x}\)`);
    expect(container.querySelector("a")).toBeNull();
  });
});
