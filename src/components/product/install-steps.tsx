import { $, component$, useSignal } from "@qwik.dev/core";
import { LuCheck, LuCopy, LuExternalLink, LuWallet } from "@qwikest/icons/lucide";
import { buildLabel, type CatalogApp } from "~/catalog-types";
import { PackageChecks } from "~/components/package-checks/package-checks";
import { sourceCostNote } from "~/cost-notes";
import { openDeepLinkInFrame } from "~/deep-link";
import { installCommand } from "~/install-methods";
import { mainAction, type InstallWay } from "~/install-ways";
import { setSourceActivated, useSettings } from "~/settings";

/** A command on one line with its Copy button; the full text stays in `title` when it is cut. */
export const CommandLine = component$<{ command: string; clip?: boolean }>(({ command, clip }) => {
  const copied = useSignal(false);
  return (
    <div class="flex items-center gap-2 bg-neutral text-neutral-content rounded-field pl-3 pr-1.5 py-1.5 min-w-0">
      <code
        class={["text-xs font-mono flex-1 min-w-0", clip ? "truncate" : "break-all"]}
        title={clip ? command : undefined}
      >
        {command}
      </code>
      <button
        type="button"
        // The box's own text color: a ghost button takes the page's, dark on
        // dark in the light theme. On hover it gets the page's background too.
        class="btn btn-sm btn-ghost shrink-0 gap-1 not-hover:text-neutral-content"
        onClick$={async () => {
          await navigator.clipboard.writeText(command);
          copied.value = true;
        }}
      >
        {copied.value ? <LuCheck aria-hidden="true" /> : <LuCopy aria-hidden="true" />}
        {copied.value ? "Copied" : "Copy"}
      </button>
    </div>
  );
});

/**
 * The link that starts an install in the software center. Snap's can't
 * tell whether anything opened from a click, so it goes through a hidden
 * frame and says so when nothing did (see `~/deep-link`).
 */
export const DeepLinkButton = component$<{
  url: string;
  needsFrame: boolean;
  class: string;
  /** "Open in your software center" unless the place already says what it opens. */
  label?: string;
}>(({ url, needsFrame, class: classes, label = "Open in your software center" }) => {
  const failed = useSignal(false);
  const open = $(async () => {
    failed.value = false;
    failed.value = !(await openDeepLinkInFrame(url));
  });
  if (!needsFrame) {
    return (
      <a href={url} class={classes} title="Opens your software center">
        {label}
      </a>
    );
  }
  return (
    <div class="flex flex-col items-start gap-1">
      <button type="button" class={classes} title="Opens your software center" onClick$={open}>
        {label}
      </button>
      {failed.value && (
        <p class="text-xs text-warning">
          Nothing opened? Check that Snap (snapd) is installed and running, or use the command
          below.{" "}
          <a href="/docs/install/#nothing-happened" class="link">
            More help
          </a>
        </p>
      )}
    </div>
  );
});

/**
 * What has to be done once before a source works at all (adding Flathub,
 * installing an AUR helper), with the button that remembers it is done.
 */
export const SetupBlock = component$<{ way: InstallWay; title?: string }>(
  ({ way, title = "Do this once first" }) => {
    const settings = useSettings();
    const setupId = way.setupId;
    if (!way.setup) return null;
    return (
      <div class="rounded-field bg-base-200 p-3 flex flex-col gap-2">
        <p class="text-sm font-semibold">{title}</p>
        <p class="text-sm text-base-content/80">{way.setup.note}</p>
        {way.setup.kind === "link" ? (
          <a
            href={way.setup.url}
            class="link link-primary text-sm break-all"
            target="_blank"
            rel="noopener"
          >
            {way.setup.url}
          </a>
        ) : (
          <CommandLine command={way.setup.command} />
        )}
        {setupId && (
          <button
            type="button"
            class="btn btn-sm btn-outline self-start"
            onClick$={() => setSourceActivated(settings.installGroups, setupId, "on")}
          >
            I've already done this
          </button>
        )}
      </div>
    );
  },
);

/**
 * How to install from one source, top to bottom in the order to do it: what
 * an outside review found, the one-time setup, the button that starts the
 * install, then the terminal command for those who prefer it.
 */
export const InstallSteps = component$<{
  way: InstallWay;
  setupToDo: boolean;
  compatWarnings?: CatalogApp["compatibilityWarnings"];
  /**
   * What the visitor asked for: `click` leaves the command out when a button
   * can do it, `terminal` shows the command alone, as two plain steps. By
   * default everything the source offers.
   */
  mode?: "click" | "terminal";
}>(({ way, setupToDo, compatWarnings, mode }) => {
  const action = mainAction(way);
  const warning = compatWarnings?.find((entry) => entry.source === way.id);
  const costNote = sourceCostNote(way.id);
  const version = way.pkg.version && way.pkg.version !== "unknown" ? way.pkg.version : undefined;

  return (
    <div class="flex flex-col gap-3">
      {warning && (
        <div
          class={[
            "text-sm rounded-field p-3 flex flex-col gap-1",
            warning.severity === "warning"
              ? "bg-warning/15 text-base-content"
              : "bg-info/15 text-base-content",
          ]}
        >
          <p>{warning.issue}</p>
          {warning.fix && <code class="font-mono text-xs break-all">{warning.fix}</code>}
        </div>
      )}

      {/* Before any install step: an issue should be read before the command is copied. */}
      <PackageChecks checks={way.pkg.checks} version={version} />

      {costNote && (
        <p class="flex items-start gap-1.5 text-sm text-base-content/70">
          <LuWallet class="text-base shrink-0 mt-0.5" aria-hidden="true" />
          {costNote}
        </p>
      )}

      {setupToDo && <SetupBlock way={way} />}

      {way.deepLink && mode !== "terminal" && (
        <DeepLinkButton
          url={way.deepLink}
          needsFrame={way.deepLinkNeedsFrame}
          class="btn btn-primary w-fit"
        />
      )}
      {action.kind === "page" && mode !== "terminal" && (
        <a href={action.url} class="btn btn-primary w-fit gap-2" target="_blank" rel="noopener">
          {action.label}
          <LuExternalLink aria-hidden="true" />
        </a>
      )}
      {!way.deepLink && !way.command && !way.page && (
        <p class="text-sm text-base-content/70">We don't have a link for this one yet.</p>
      )}
      {way.attribution && <p class="text-xs text-base-content/70">{way.attribution}</p>}

      {way.command && mode === "terminal" && (
        <ol class="list-decimal pl-5 flex flex-col gap-3">
          <li>
            <p class="font-semibold">Open the app called Terminal.</p>
            <p class="text-sm text-base-content/70">
              It's in your app menu. On many systems, Ctrl+Alt+T opens it too.
            </p>
          </li>
          <li>
            <p class="font-semibold">Paste this line, then press Enter.</p>
            <p class="text-sm text-base-content/70 mb-1.5">
              It may ask for your password. Nothing shows while you type it: that's normal.
            </p>
            <CommandLine command={way.command} />
          </li>
        </ol>
      )}
      {way.command && mode !== "terminal" && !(mode === "click" && (way.deepLink || way.page)) && (
        <div class="flex flex-col gap-1.5">
          <p class="text-sm text-base-content/70">
            {way.deepLink
              ? "Or paste this in a terminal, then press Enter:"
              : "Paste this in a terminal, then press Enter:"}
          </p>
          <CommandLine command={way.command} />
        </div>
      )}

      {way.otherBuilds.length > 0 && (
        <details class="text-sm">
          <summary class="link link-primary cursor-pointer w-fit">
            {way.otherBuilds.length === 1
              ? "1 other build"
              : `${way.otherBuilds.length} other builds`}{" "}
            from {way.label}
          </summary>
          <ul class="mt-2 flex flex-col gap-2">
            {way.otherBuilds.map((build) => {
              const command = installCommand(build);
              return (
                <li key={`${build.source}:${build.name}`} class="flex flex-col gap-1">
                  <span>
                    <span class="font-medium">{buildLabel(build)}</span>
                    <span class="text-base-content/70 font-mono text-xs"> {build.name}</span>
                  </span>
                  {command && <CommandLine command={command} />}
                  <PackageChecks checks={build.checks} version={build.version} />
                </li>
              );
            })}
          </ul>
        </details>
      )}

      {way.websiteLink && (
        <a
          href={way.websiteLink.url}
          class="link text-sm w-fit inline-flex items-center gap-1"
          target="_blank"
          rel="noopener"
        >
          {`See it on ${way.websiteLink.label}`}
          <LuExternalLink class="text-xs" aria-hidden="true" />
        </a>
      )}
    </div>
  );
});
