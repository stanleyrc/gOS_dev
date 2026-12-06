const releaseLabel =
  process.env.REACT_APP_RELEASE_TAG ||
  process.env.REACT_APP_RELEASE_COMMIT ||
  "local-dev";

// Talk / demo instances (served from a folder ending in "_demo", e.g. gOS_sc_demo) show no person names on any page (brief ho).
const demoInstance = typeof window !== "undefined" && /_demo(\/|$)/.test(window.location?.pathname || "");

const siteConfig = {
  siteName: "gOS",
  footerText: demoInstance ? `gOS ©${new Date().getFullYear()}` : `gOS ©${new Date().getFullYear()} Created by C. Xanthopoulakis | ${releaseLabel}`,
  releaseLabel,
};

const language = "english";

export { siteConfig, language };
