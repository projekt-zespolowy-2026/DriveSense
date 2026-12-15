import { describe, expect, it } from "vitest"

import {
  buildLoginPath,
  getLoginRedirectPath,
  getReturnToFromSearch,
  getSafeReturnTo,
  resolvePostLoginPath,
} from "./return-to"

describe("safe returnTo", () => {
  it.each([
    ["/driver", "/driver"],
    ["/mechanic", "/mechanic"],
    ["/admin", "/admin"],
    ["/driver?tab=trips", "/driver?tab=trips"],
    ["/driver?tab=trips&page=2", "/driver?tab=trips&page=2"],
    ["/driver#details", "/driver#details"],
    ["/driver?tab=trips#details", "/driver?tab=trips#details"],
    ["/", "/"],
    ["/driver/../mechanic", "/mechanic"],
    ["/driver/%C5%82adunek", "/driver/%C5%82adunek"],
    ["/driver?q=Warszawa%20Centrum", "/driver?q=Warszawa%20Centrum"],
  ])("accepts and normalizes relative internal path %s", (input, expected) => {
    expect(getSafeReturnTo(input)).toBe(expected)
  })

  it.each([
    null,
    undefined,
    "",
    "driver",
    "https://evil.example/driver",
    "http://evil.example",
    "//evil.example",
    "///evil.example",
    "///evil.example/driver",
    "/\\evil.example",
    "\\\\evil.example",
    "/%5Cevil.example",
    "/%5cevil.example",
    "/%2F%2Fevil.example",
    "/%2f%2fevil.example",
    "/%252F%252Fevil.example",
    "/%252f%252fevil.example",
    "/%2e%2e//evil.example",
    "/..//evil.example",
    "/foo/../..//evil.example",
    "/%09/evil.example",
    "/%0d%0aLocation:%20https://evil.example",
    "/%00/evil.example",
    " /driver",
    "/driver ",
    "/\t/evil.example",
    "//evil.example/%2e%2e/driver",
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "/login",
    "/login/",
    "/login?returnTo=%2Fadmin",
    "/login#section",
    "/LOGIN",
    "/login/../login",
    "/%6Cogin",
    "/%6cogin?returnTo=/admin",
    "/login%2F",
  ])("rejects unsafe or looping returnTo %s", (input) => {
    expect(getSafeReturnTo(input)).toBeNull()
  })

  it("builds a login path with an encoded safe returnTo", () => {
    const path = buildLoginPath("/driver?tab=trips&page=2")
    expect(path.startsWith("/login?returnTo=")).toBe(true)
    expect(path).toBe(
      "/login?returnTo=%2Fdriver%3Ftab%3Dtrips%26page%3D2",
    )
    expect(getReturnToFromSearch(path.slice("/login".length))).toBe(
      "/driver?tab=trips&page=2",
    )
  })

  it("omits invalid returnTo from the login path", () => {
    expect(buildLoginPath("https://evil.example")).toBe("/login")
    expect(buildLoginPath("//evil.example")).toBe("/login")
    expect(buildLoginPath("/login?returnTo=/admin")).toBe("/login")
    expect(buildLoginPath(null)).toBe("/login")
  })

  it("drops returnTo after explicit logout but keeps it for expiry", () => {
    expect(getLoginRedirectPath("/driver?tab=1", "logout")).toBe("/login")
    expect(getLoginRedirectPath("/driver?tab=1", "expired")).toBe(
      "/login?returnTo=%2Fdriver%3Ftab%3D1",
    )
    expect(getLoginRedirectPath("/driver?tab=1", undefined)).toBe(
      "/login?returnTo=%2Fdriver%3Ftab%3D1",
    )
  })

  it("resolves post-login paths to safe returnTo or role home", () => {
    expect(resolvePostLoginPath("driver", "/driver?tab=1")).toBe(
      "/driver?tab=1",
    )
    expect(resolvePostLoginPath("driver", "/mechanic?tab=1")).toBe(
      "/mechanic?tab=1",
    )
    expect(resolvePostLoginPath("mechanic", "https://evil.example")).toBe(
      "/mechanic",
    )
    expect(resolvePostLoginPath("admin", "/login?returnTo=/admin")).toBe(
      "/admin",
    )
  })

  it("reads returnTo query parameters across encoded locations", () => {
    expect(
      getReturnToFromSearch(
        "?returnTo=%2Fdriver%3Ftab%3Dtrips%26page%3D2",
      ),
    ).toBe("/driver?tab=trips&page=2")
    expect(getReturnToFromSearch("?foo=bar")).toBeNull()
    expect(getReturnToFromSearch("?returnTo=https%3A%2F%2Fevil.example")).toBeNull()
  })
})
