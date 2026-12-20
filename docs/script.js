const STATE_LABELS = Object.freeze({
  valid: "Valid",
  "renewal-soon": "Renewal due",
  expired: "Expired",
  error: "Check failed",
});

const STATE_MESSAGES = Object.freeze({
  valid: "Active certificate — next automatic renewal opens 30 days before expiry.",
  "renewal-soon": "Inside the 30-day renewal window — scheduled for renewal on the next run.",
  expired: "This certificate is no longer valid and needs renewal.",
  error: "The latest automated certificate check failed.",
});

function displayValue(value) {
  return typeof value === "string" && value.trim() ? value.trim() : "Not available";
}

function displayList(value) {
  return Array.isArray(value) && value.length > 0 ? value.join(", ") : "Not available";
}

export function formatTaipei(iso) {
  if (!iso || Number.isNaN(Date.parse(iso))) {
    return "Not available";
  }

  const formatted = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Asia/Taipei",
    timeZoneName: "shortOffset",
    hourCycle: "h23",
  }).format(new Date(iso));

  return formatted.replace("GMT+8", "UTC+8");
}

export function formatRelativeTime(iso, nowMs = Date.now()) {
  if (!iso) {
    return "";
  }
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) {
    return "";
  }
  const diffSeconds = Math.round((ts - nowMs) / 1000);
  const absSeconds = Math.abs(diffSeconds);
  if (absSeconds < 45) {
    return "just now";
  }

  const units = [
    ["year", 365 * 86400],
    ["month", 30 * 86400],
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ];
  for (const [unit, size] of units) {
    if (absSeconds >= size) {
      const value = Math.round(absSeconds / size);
      const label = value === 1 ? unit : `${unit}s`;
      return diffSeconds < 0 ? `${value} ${label} ago` : `in ${value} ${label}`;
    }
  }
  return "just now";
}

function formatShortTaipei(iso) {
  if (!iso || Number.isNaN(Date.parse(iso))) {
    return null;
  }
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Taipei",
  }).format(new Date(iso));
}

// Percentage of the certificate lifetime still ahead, based on the current
// moment and the validity window in the status data. Returns null when the
// window is missing or malformed.
export function lifePercentRemaining(data, nowMs = Date.now()) {
  if (!data || typeof data !== "object") {
    return null;
  }
  const start = Date.parse(data.valid_from);
  const end = Date.parse(data.valid_until);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
    return null;
  }
  const percent = Math.round(((end - nowMs) / (end - start)) * 100);
  return Math.min(100, Math.max(0, percent));
}

export function statusViewModel(data, error = null, nowMs = Date.now()) {
  if (error || !data || typeof data !== "object") {
    return {
      state: "error",
      label: "Unavailable",
      message: "Certificate status could not be loaded. Try again later.",
      lifePercent: null,
      fields: {
        domain: "Not available",
        issuer: "Not available",
        keyAlgorithm: "Not available",
        validFrom: "Not available",
        expires: "Not available",
        san: "Not available",
        daysRemaining: "Not available",
        fingerprint: "Not available",
        lastChecked: "Not available",
        lastRenewal: "Not available",
      },
      relative: {
        validFrom: "",
        expires: "",
        lastChecked: "",
        lastRenewal: "",
      },
    };
  }

  const state = Object.hasOwn(STATE_LABELS, data.status) ? data.status : "error";
  const hasDays = Number.isFinite(data.days_remaining);

  return {
    state,
    label: STATE_LABELS[state],
    message: STATE_MESSAGES[state],
    lifePercent: lifePercentRemaining(data, nowMs),
    fields: {
      domain: displayValue(data.domain),
      issuer: displayValue(data.issuer),
      keyAlgorithm: displayValue(data.key_algorithm),
      validFrom: formatTaipei(data.valid_from),
      expires: formatTaipei(data.valid_until),
      san: displayList(data.san),
      daysRemaining: hasDays ? `${data.days_remaining} days` : "Not available",
      fingerprint: displayValue(data.fingerprint_sha256),
      lastChecked: formatTaipei(data.last_checked),
      lastRenewal: formatTaipei(data.last_renewal),
    },
    relative: {
      validFrom: formatRelativeTime(data.valid_from, nowMs),
      expires: formatRelativeTime(data.valid_until, nowMs),
      lastChecked: formatRelativeTime(data.last_checked, nowMs),
      lastRenewal: formatRelativeTime(data.last_renewal, nowMs),
    },
  };
}

function renderLifecycle(model, data) {
  const section = document.querySelector("#lifecycle");
  const fill = section?.querySelector("[data-lifecycle-fill]");
  const needle = section?.querySelector("[data-lifecycle-needle]");
  const caption = document.querySelector("[data-lifecycle-caption]");
  const start = section?.querySelector("[data-lifecycle-start]");
  const end = section?.querySelector("[data-lifecycle-end]");

  if (!section || !fill || !caption || !start || !end) {
    return;
  }

  section.dataset.state = model.state;

  if (model.lifePercent === null) {
    fill.style.transform = "scaleX(0)";
    if (needle) {
      needle.style.transform = "translateX(0%)";
    }
    caption.textContent = "Remaining lifetime is unavailable.";
  } else {
    fill.style.transform = `scaleX(${model.lifePercent / 100})`;
    if (needle) {
      const elapsed = Math.min(99.5, Math.max(0, 100 - model.lifePercent));
      needle.style.transform = `translateX(${elapsed}%)`;
    }
    caption.textContent = `${model.lifePercent}% of lifetime remaining`;
  }

  const startLabel = formatShortTaipei(data?.valid_from);
  const endLabel = formatShortTaipei(data?.valid_until);
  start.textContent = startLabel ? `Issued ${startLabel}` : "Not available";
  end.textContent = endLabel ? `Expires ${endLabel}` : "Not available";
}

function render(model, data) {
  const status = document.querySelector("#status");
  status.className = `status-line status--${model.state}`;
  status.querySelector("[data-status-label]").textContent = model.label;
  document.querySelector("#status-message").textContent = model.message;
  document.body.dataset.state = model.state;

  const fields = {
    domain: model.fields.domain,
    issuer: model.fields.issuer,
    "key-algorithm": model.fields.keyAlgorithm,
    "valid-from": model.fields.validFrom,
    expires: model.fields.expires,
    san: model.fields.san,
    "days-remaining": model.fields.daysRemaining,
    fingerprint: model.fields.fingerprint,
    "last-checked": model.fields.lastChecked,
    "last-renewal": model.fields.lastRenewal,
  };

  for (const [id, value] of Object.entries(fields)) {
    document.getElementById(id).textContent = value;
  }

  for (const [key, rel] of Object.entries(model.relative ?? {})) {
    const el = document.querySelector(`[data-since="${key}"]`);
    if (!el) {
      continue;
    }
    el.textContent = rel;
    el.hidden = !rel;
  }

  renderLifecycle(model, data);
}

// The PFX download only exists after the first successful issuance; hide the
// link and curl snippet when it is not (yet) published instead of leading to 404.
async function loadPfxAvailability() {
  const link = document.querySelector("[data-pfx-link]");
  const command = document.querySelector("[data-pfx-command]");
  if (!link) {
    return;
  }
  try {
    const response = await fetch("./valoutils/localhost.pfx", { method: "HEAD" });
    const unavailable = !response.ok;
    link.hidden = unavailable;
    if (command) {
      command.hidden = unavailable;
    }
  } catch {
    link.hidden = true;
    if (command) {
      command.hidden = true;
    }
  }
}

function effectiveTheme() {
  const explicit = document.documentElement.dataset.theme;
  if (explicit === "light" || explicit === "dark") {
    return explicit;
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function initThemeToggle() {
  const button = document.querySelector("[data-theme-toggle]");
  const label = button?.querySelector("[data-theme-label]");
  if (!button || !label) {
    return;
  }

  const syncLabel = () => {
    const current = effectiveTheme();
    label.textContent = current === "dark" ? "Light" : "Dark";
    button.setAttribute("aria-label", `Switch to ${current === "dark" ? "light" : "dark"} theme`);
  };

  syncLabel();
  button.addEventListener("click", () => {
    const root = document.documentElement;
    const next = effectiveTheme() === "dark" ? "light" : "dark";
    root.classList.add("theme-changing");
    root.dataset.theme = next;
    try {
      localStorage.setItem("valoutils-theme", next);
    } catch {}
    syncLabel();
    requestAnimationFrame(() =>
      requestAnimationFrame(() => root.classList.remove("theme-changing")),
    );
  });
}

function initCopyButtons() {
  const buttons = document.querySelectorAll("[data-copy-target]");
  for (const button of buttons) {
    let resetTimer = 0;
    button.addEventListener("click", async () => {
      const target = button.dataset.copyTarget;
      const source =
        target === "fingerprint"
          ? document.getElementById("fingerprint")
          : document.querySelector("[data-curl-command]");
      const text = source?.textContent?.trim();
      if (!text || text === "Loading" || text === "Not available") {
        return;
      }
      try {
        await navigator.clipboard.writeText(text);
        clearTimeout(resetTimer);
        button.dataset.copied = "true";
        resetTimer = window.setTimeout(() => {
          delete button.dataset.copied;
        }, 1600);
      } catch {}
    });
  }
}

async function loadStatus() {
  void loadPfxAvailability();
  try {
    const response = await fetch(`./cert-status.json?ts=${Date.now()}`, {
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error(`Status request failed with HTTP ${response.status}`);
    }
    const data = await response.json();
    render(statusViewModel(data), data);
  } catch (error) {
    render(statusViewModel(null, error), null);
  }
}

if (typeof document !== "undefined") {
  initThemeToggle();
  initCopyButtons();
  void loadStatus();
}
