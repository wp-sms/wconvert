export function whenInViewport(element: Element, report: () => void): () => void {
  const Observer = window.IntersectionObserver;

  // No observer means no way to tell "on the page" from "on the screen". The
  // overlay reading is the one that over-counts rather than under-counts, and
  // an Impression that never arrives makes the conversion rate's denominator
  // wrong for every Optin on the install.
  if (typeof Observer !== 'function') {
    report();

    return () => {};
  }

  const observer = new Observer((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      // Once. An Optin scrolled past twice was seen once (CONTEXT.md,
      // Impression).
      observer.disconnect();
      report();
    }
  });

  observer.observe(element);
  return () => observer.disconnect();
}
