// YoonSpace - A lightweight browser for Engineers
// Copyright (C) 2026 Kana Wesley Yamada
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with this program.  If not, see <https://www.gnu.org/licenses/>.

import { app, session } from "electron";
import type {
  DnsSettings,
  DnsTestResult,
  SecureDnsMode,
  SecureDnsProviderId,
} from "../src/types";

export const DOH_PROVIDER_TEMPLATES: Record<Exclude<SecureDnsProviderId, "custom">, string> = {
  cloudflare: "https://chrome.cloudflare-dns.com/dns-query",
  quad9: "https://dns.quad9.net/dns-query",
  google: "https://dns.google/dns-query",
  nextdns: "https://dns.nextdns.io/dns-query",
  opendns: "https://doh.opendns.com/dns-query",
  cleanbrowsing: "https://doh.cleanbrowsing.org/doh/family-filter/",
  wikimedia: "https://wikimedia-dns.org/dns-query",
  adguard: "https://dns.adguard-dns.com/dns-query",
  mullvad: "https://dns.mullvad.net/dns-query",
};

const FORBIDDEN_PARTITION = "forbidden-mode";

// Minimal RFC 1035 DNS wire query for "example.com" (A, IN, RD=1)
const PROBE_DNS_QUERY = Uint8Array.from([
  0x12, 0x34, // Transaction ID
  0x01, 0x00, // Standard query, recursion desired
  0x00, 0x01, // QDCOUNT = 1
  0x00, 0x00, // ANCOUNT = 0
  0x00, 0x00, // NSCOUNT = 0
  0x00, 0x00, // ARCOUNT = 0
  0x07, 0x65, 0x78, 0x61, 0x6d, 0x70, 0x6c, 0x65, // "example"
  0x03, 0x63, 0x6f, 0x6d, // "com"
  0x00, // Root label
  0x00, 0x01, // QTYPE = A
  0x00, 0x01, // QCLASS = IN
]);

export function parseCustomDohTemplates(raw: string): {
  valid: boolean;
  templates: string[];
  error?: string;
} {
  const trimmed = (raw || "").trim();
  if (!trimmed) {
    return { valid: false, templates: [], error: "Enter at least one HTTPS DoH URI template." };
  }

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const templates: string[] = [];

  for (const token of tokens) {
    // Allow RFC 8484 optional {?dns} / {&dns} template expressions
    const stripped = token.replace(/\{[?&]dns\}/gi, "");
    if (/[{}]/.test(stripped)) {
      return {
        valid: false,
        templates: [],
        error: `Unsupported URI template variable in "${token}". Only {?dns} is supported.`,
      };
    }

    let parsed: URL;
    try {
      parsed = new URL(stripped);
    } catch {
      return {
        valid: false,
        templates: [],
        error: `Invalid URL format: "${token}".`,
      };
    }

    if (parsed.protocol !== "https:") {
      return {
        valid: false,
        templates: [],
        error: `DoH endpoint must use https:// ("${token}").`,
      };
    }
    if (!parsed.hostname) {
      return {
        valid: false,
        templates: [],
        error: `Missing hostname in "${token}".`,
      };
    }
    if (parsed.username || parsed.password) {
      return {
        valid: false,
        templates: [],
        error: `DoH URI must not include credentials ("${token}").`,
      };
    }

    templates.push(token);
  }

  return { valid: true, templates };
}

export function resolveSecureDnsServers(settings?: DnsSettings): {
  mode: SecureDnsMode;
  servers: string[];
  warning?: string;
} {
  const mode: SecureDnsMode = settings?.mode ?? "automatic";
  if (mode === "off") {
    return { mode: "off", servers: [] };
  }
  if (mode === "automatic") {
    return { mode: "automatic", servers: [] };
  }

  const provider: SecureDnsProviderId = settings?.provider ?? "cloudflare";
  if (provider === "custom") {
    const parsed = parseCustomDohTemplates(settings?.custom_templates ?? "");
    if (!parsed.valid || parsed.templates.length === 0) {
      return {
        mode: "automatic",
        servers: [],
        warning: parsed.error || "Invalid custom DoH template; falling back to automatic mode.",
      };
    }
    return { mode: "secure", servers: parsed.templates };
  }

  const template = DOH_PROVIDER_TEMPLATES[provider] ?? DOH_PROVIDER_TEMPLATES.cloudflare;
  return { mode: "secure", servers: [template] };
}

export function applyDnsSettings(settings?: DnsSettings): {
  appliedMode: SecureDnsMode;
  servers: string[];
  warning?: string;
} {
  if (!app.isReady()) {
    return { appliedMode: settings?.mode ?? "automatic", servers: [] };
  }

  const resolved = resolveSecureDnsServers(settings);
  try {
    app.configureHostResolver({
      enableBuiltInResolver: resolved.mode !== "off",
      secureDnsMode: resolved.mode,
      secureDnsServers: resolved.mode === "secure" ? resolved.servers : [],
    });
  } catch (err) {
    console.error("[YoonSpace] configureHostResolver failed:", err);
  }

  // Flush cached DNS records so changes take effect immediately across both partitions.
  void session.defaultSession.clearHostResolverCache().catch(() => {});
  void session.fromPartition(FORBIDDEN_PARTITION).clearHostResolverCache().catch(() => {});

  return {
    appliedMode: resolved.mode,
    servers: resolved.servers,
    warning: resolved.warning,
  };
}

export async function testDohServer(rawTemplate: string): Promise<DnsTestResult> {
  const parsed = parseCustomDohTemplates(rawTemplate);
  if (!parsed.valid || parsed.templates.length === 0) {
    return { ok: false, error: parsed.error || "Invalid DoH endpoint." };
  }

  const first = parsed.templates[0];
  const postEndpoint = first.replace(/\{[?&]dns\}/gi, "");
  const t0 = Date.now();

  try {
    let res = await fetch(postEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/dns-message",
        Accept: "application/dns-message",
      },
      body: PROBE_DNS_QUERY,
      signal: AbortSignal.timeout(5000),
    });

    // Some DoH servers only accept RFC 8484 GET ?dns=<base64url>
    if (res.status === 405) {
      const dnsB64 = Buffer.from(PROBE_DNS_QUERY).toString("base64url");
      const sep = postEndpoint.includes("?") ? "&" : "?";
      res = await fetch(`${postEndpoint}${sep}dns=${dnsB64}`, {
        method: "GET",
        headers: { Accept: "application/dns-message" },
        signal: AbortSignal.timeout(5000),
      });
    }

    const latency_ms = Math.max(1, Date.now() - t0);
    if (!res.ok) {
      return { ok: false, latency_ms, error: `Server responded with HTTP ${res.status}.` };
    }

    const buf = new Uint8Array(await res.arrayBuffer());
    // Valid DNS response header is >= 12 bytes and has QR bit (0x80) set in flags byte 2
    if (buf.length < 12 || (buf[2] & 0x80) === 0) {
      return { ok: false, latency_ms, error: "Endpoint did not return a valid DNS response." };
    }

    return { ok: true, latency_ms };
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.name === "TimeoutError"
          ? "Connection timed out (5s)."
          : err.message
        : String(err);
    return { ok: false, error: msg };
  }
}
