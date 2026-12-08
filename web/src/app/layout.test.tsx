import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import RootLayout from "./layout";

const originalMode = process.env.NEXT_PUBLIC_TES_PUBLIC_MODE;

afterEach(() => {
  if (originalMode === undefined) {
    delete process.env.NEXT_PUBLIC_TES_PUBLIC_MODE;
  } else {
    process.env.NEXT_PUBLIC_TES_PUBLIC_MODE = originalMode;
  }
});

describe("dashboard layout", () => {
  it("discloses shared runs and hides operator navigation in public mode", () => {
    process.env.NEXT_PUBLIC_TES_PUBLIC_MODE = "1";
    const html = renderToStaticMarkup(<RootLayout><div>Test</div></RootLayout>);
    expect(html).toContain("runs and their data are shared with every visitor");
    expect(html).not.toContain('href="/workers"');
    expect(html).not.toContain('href="/tournaments"');
  });

  it("retains operator navigation in local mode", () => {
    delete process.env.NEXT_PUBLIC_TES_PUBLIC_MODE;
    const html = renderToStaticMarkup(<RootLayout><div>Test</div></RootLayout>);
    expect(html).toContain('href="/workers"');
    expect(html).toContain('href="/tournaments"');
  });
});
