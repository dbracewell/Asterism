import {
  expect,
  test as base,
  type ConsoleMessage,
  type Locator,
} from "@playwright/test";

export { expect, request } from "@playwright/test";
export type {
  BrowserContext,
  Locator,
  Page,
  WebSocketRoute,
} from "@playwright/test";

/** A console report of a Content Security Policy refusal (US-86.5). */
export function isCspViolation(text: string): boolean {
  return /Content Security Policy/i.test(text);
}

/**
 * Text a production build shows in place of a real message (US-139.4): React's
 * minified errors (#441 for a server action or Server Component error whose
 * message was hidden) and Next's generic Server Components error.
 */
const HIDDEN_ERROR_TEXT = "Minified React error|Server Components render";

export function isHiddenErrorText(text: string): boolean {
  return new RegExp(HIDDEN_ERROR_TEXT).test(text);
}

const HIDDEN_ERROR_BINDING = "__asterismHiddenErrorText";

/**
 * Reports page text matching isHiddenErrorText as it appears, so a toast that
 * disappears again still counts. Runs in the page; scripts and styles are not
 * visible text and are skipped.
 */
function watchForHiddenErrorText({
  binding,
  source,
}: {
  binding: string;
  source: string;
}) {
  const pattern = new RegExp(source);
  const report = (node: Node) => {
    const element =
      node.nodeType === Node.ELEMENT_NODE
        ? (node as Element)
        : node.parentElement;
    if (!element || element.closest("script, style, noscript, template"))
      return;
    const text = node.textContent ?? "";
    if (pattern.test(text))
      (window as unknown as Record<string, (text: string) => void>)[binding]?.(
        text.trim().slice(0, 300),
      );
  };
  const start = () => {
    report(document.body);
    new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === "characterData") report(mutation.target);
        mutation.addedNodes.forEach(report);
      }
    }).observe(document.documentElement, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  };
  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
}

/**
 * Every browser case must fail on unhandled application errors, on any
 * Content Security Policy refusal, and on minified or generic error text: the
 * suite runs a production build under the real page policy, so a blocked
 * script, style, image, font or WebSocket shows up here, and so does a message
 * the build hid from people.
 */
export const test = base.extend<{
  browserErrors: void;
  /** Set only by cases that provoke a refusal to prove the policy holds. */
  cspViolationsExpected: boolean;
  /** Set only by cases that provoke hidden-error text on purpose. */
  errorTextExpected: boolean;
}>({
  cspViolationsExpected: [false, { option: true }],
  errorTextExpected: [false, { option: true }],
  browserErrors: [
    async ({ page, cspViolationsExpected, errorTextExpected }, use) => {
      const errors: string[] = [];
      const violations: string[] = [];
      const hiddenErrors: string[] = [];
      const record = (error: Error) =>
        errors.push(error.stack ?? error.message);
      const recordConsole = (message: ConsoleMessage) => {
        const text = message.text();
        if (isCspViolation(text)) violations.push(text);
        if (isHiddenErrorText(text)) hiddenErrors.push(`console: ${text}`);
      };
      page.on("pageerror", record);
      page.on("console", recordConsole);
      await page.exposeFunction(HIDDEN_ERROR_BINDING, (text: string) => {
        hiddenErrors.push(`page: ${text}`);
      });
      await page.addInitScript(watchForHiddenErrorText, {
        binding: HIDDEN_ERROR_BINDING,
        source: HIDDEN_ERROR_TEXT,
      });
      await use();
      page.off("pageerror", record);
      page.off("console", recordConsole);
      expect(errors, "Unhandled browser errors").toEqual([]);
      if (!cspViolationsExpected)
        expect(violations, "Content Security Policy violations").toEqual([]);
      if (!errorTextExpected)
        expect(
          [...new Set(hiddenErrors)],
          "Minified React or generic Server Components error text",
        ).toEqual([]);
    },
    { auto: true },
  ],
});

/**
 * Waits until every finite animation and transition inside `locator` has
 * finished, so a check such as axe sees the settled state rather than a fade.
 * Two frames first: a transition only appears once styles recalculate.
 * Infinite animations (spinners) are ignored; they never finish.
 */
export async function animationsSettled(locator: Locator): Promise<void> {
  await locator.evaluate(async (node) => {
    await new Promise((done) =>
      requestAnimationFrame(() => requestAnimationFrame(done)),
    );
    await Promise.all(
      node
        .getAnimations({ subtree: true })
        .filter(
          (animation) => animation.effect?.getTiming().iterations !== Infinity,
        )
        .map((animation) => animation.finished.catch(() => undefined)),
    );
  });
}
