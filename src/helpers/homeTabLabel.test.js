import { cardName, homeTabLabel } from "./homeTabLabel";

describe("homeTabLabel", () => {
  it("names the tab by the records", () => {
    expect(homeTabLabel([{ pair: "P1", entry_type: "patient" }, { pair: "P1_c", entry_type: "cell" }])).toBe("Patients");
    expect(homeTabLabel([{ pair: "S1" }, { pair: "P1", entry_type: "patient" }])).toBe("Samples");
    expect(homeTabLabel([{ pair: "S1" }])).toBe("Samples");
    expect(homeTabLabel([])).toBe("Samples");
    expect(homeTabLabel([{ pair: "GBM39", entry_type: "patient", data_type: ["droplet_hic"] }])).toBe("Samples");
  });
  it("drops version suffixes from card names", () => {
    expect(cardName({ pair: "BWH69_v7d5_c11", entry_type: "patient" })).toBe("BWH69");
    expect(cardName({ pair: "MGH303_PRI_REC_clean_rr3", entry_type: "patient" })).toBe("MGH303");
    expect(cardName({ pair: "GBM39-ER" })).toBe("GBM39-ER");
    expect(cardName({ pair: "BWH69_v7d5_c11" })).toBe("BWH69_v7d5_c11");
    expect(cardName({ pair: "COLO320_HSR", display_name: "COLO320 HSR" })).toBe("COLO320 HSR");
    expect(cardName({ pair: "GBM39" })).toBe("GBM39");
    expect(cardName({ pair: "GBM39_ER", entry_type: "patient", sample: "GBM39-ER" })).toBe("GBM39-ER");
    expect(cardName({ pair: "BWH69_v7d5_c11", entry_type: "patient", patient: "BWH69" })).toBe("BWH69");
  });
});
