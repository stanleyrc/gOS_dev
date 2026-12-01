/** @jest-environment node */

import GnomadAfRenderer from "./gnomadAfRenderer";

function renderGnomadAf(props) {
  return new GnomadAfRenderer(props).render();
}

describe("GnomadAfRenderer", () => {
  test("links a formatted allele frequency to gnomAD in a new tab", () => {
    const renderer = renderGnomadAf({
      value: "0.000000012345",
      record: { Variant_g: "1:3329058-3329058 G>T" },
      format: ".2%", // Legacy dataset configuration.
    });
    const link = renderer.props.children;
    const event = { stopPropagation: jest.fn() };

    link.props.onClick(event);

    expect(event.stopPropagation).toHaveBeenCalledTimes(1);
    expect(link.type).toBe("a");
    expect(link.props.children).toBe("1.23e-6%");
    expect(link.props.href).toBe(
      "https://gnomad.broadinstitute.org/variant/1-3329058-G-T?dataset=gnomad_r2_1",
    );
    expect(link.props.target).toBe("_blank");
    expect(link.props.rel).toBe("noopener noreferrer");
    expect(link.props["aria-label"]).toBe(
      "Open variant 1-3329058-G-T in gnomAD",
    );
    expect(renderer.props.title).toBe("Click to open gnomAD.");
  });

  test("keeps a frequency non-clickable when genomic alleles are unavailable", () => {
    const renderer = renderGnomadAf({
      value: 0.25,
      record: { Variant_g: "unavailable" },
      format: ".3g",
    });

    expect(renderer.type).toBe("span");
    expect(renderer.props.children).toBe("2.50e+1%");
  });

  test("distinguishes a zero frequency from missing data", () => {
    expect(renderGnomadAf({ value: 0 }).props.children).toBe("0.00e+0%");
  });

  test.each([null, undefined, "", "NA", Infinity])("keeps the missing-value placeholder for %p", (value) => {
    const renderer = renderGnomadAf({
      value,
      record: { Variant_g: "1:3329058-3329058 G>T" },
    });

    expect(renderer.props.italic).toBe(true);
    expect(renderer.props.disabled).toBe(true);
  });

});
