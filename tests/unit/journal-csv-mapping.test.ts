import { describe, expect, it } from "vitest";
import { parseCsv } from "@/modules/journal/csv";
import {
  buildMappedCsv,
  inferInstrumentCategory,
  normalizeDateTime,
  normalizeDirection,
  normalizeNumber,
  normalizeStatus,
  suggestMapping,
  type MappingOptions,
} from "@/modules/journal/csv-mapping";

const OPTIONS: MappingOptions = {
  accountCurrency: "USD",
  dateOrder: "auto",
  netFromComponents: false,
};

function resultRows(csv: string): Record<string, string>[] {
  const parsed = parseCsv(csv);
  return parsed.rows.map((cells) =>
    Object.fromEntries(parsed.headers.map((header, index) => [header, cells[index] ?? ""])),
  );
}

describe("suggestMapping", () => {
  it("maps the documented template onto itself", () => {
    const headers = [
      "symbol",
      "instrumentCategory",
      "direction",
      "status",
      "accountCurrency",
      "entryPrice",
      "openAt",
      "netResult",
    ];
    const mapping = suggestMapping(headers);
    expect(mapping.symbol).toBe(0);
    expect(mapping.instrumentCategory).toBe(1);
    expect(mapping.direction).toBe(2);
    expect(mapping.accountCurrency).toBe(4);
    expect(mapping.entryPrice).toBe(5);
    expect(mapping.openAt).toBe(6);
    expect(mapping.netResult).toBe(7);
  });

  it("maps a MetaTrader-style history export, pairing repeated Time/Price headers", () => {
    const headers = [
      "Ticket",
      "Open Time",
      "Type",
      "Size",
      "Item",
      "Price",
      "S / L",
      "T / P",
      "Close Time",
      "Price",
      "Commission",
      "Swap",
      "Profit",
    ];
    const mapping = suggestMapping(headers);
    expect(mapping.openAt).toBe(1);
    expect(mapping.direction).toBe(2);
    expect(mapping.lotSize).toBe(3);
    expect(mapping.symbol).toBe(4);
    expect(mapping.entryPrice).toBe(5);
    expect(mapping.stopLossPrice).toBe(6);
    expect(mapping.takeProfitPrice).toBe(7);
    expect(mapping.closeAt).toBe(8);
    expect(mapping.exitPrice).toBe(9);
    expect(mapping.commission).toBe(10);
    expect(mapping.swap).toBe(11);
    expect(mapping.netResult).toBe(12);
  });

  it("maps a cTrader-style positions export", () => {
    const headers = [
      "Position ID",
      "Symbol",
      "Trade Type",
      "Volume",
      "Entry Time",
      "Entry Price",
      "Closing Time",
      "Closing Price",
      "Commission",
      "Swap",
      "Net Profit",
    ];
    const mapping = suggestMapping(headers);
    expect(mapping.symbol).toBe(1);
    expect(mapping.direction).toBe(2);
    expect(mapping.lotSize).toBe(3);
    expect(mapping.openAt).toBe(4);
    expect(mapping.entryPrice).toBe(5);
    expect(mapping.closeAt).toBe(6);
    expect(mapping.exitPrice).toBe(7);
    expect(mapping.netResult).toBe(10);
  });
});

describe("value normalization", () => {
  it("normalizes direction wording and pending order types", () => {
    expect(normalizeDirection("buy")).toBe("BUY");
    expect(normalizeDirection("Long")).toBe("BUY");
    expect(normalizeDirection("buy limit")).toBe("BUY");
    expect(normalizeDirection("Sell Stop")).toBe("SELL");
    expect(normalizeDirection("sell")).toBe("SELL");
    expect(normalizeDirection("swap")).toBe("SWAP");
  });

  it("derives status from the close time when no status column exists", () => {
    expect(normalizeStatus("", "2026-01-05T10:30")).toBe("CLOSED");
    expect(normalizeStatus("", "")).toBe("OPEN");
    expect(normalizeStatus("Closed", "")).toBe("CLOSED");
    expect(normalizeStatus("cancelled", "")).toBe("CANCELLED");
  });

  it("strips thousands separators and keeps accounting negatives", () => {
    expect(normalizeNumber("1,234.56")).toBe("1234.56");
    expect(normalizeNumber(" 1 234.5 ")).toBe("1234.5");
    expect(normalizeNumber("(12.40)")).toBe("-12.40");
    expect(normalizeNumber("-3.5")).toBe("-3.5");
    expect(normalizeNumber("")).toBe("");
    expect(normalizeNumber("not-a-number")).toBe("not-a-number");
  });

  it("infers instrument categories from common symbols", () => {
    expect(inferInstrumentCategory("EURUSD")).toBe("FX_MAJOR");
    expect(inferInstrumentCategory("GBPJPY")).toBe("JPY_QUOTE");
    expect(inferInstrumentCategory("AUDNZD")).toBe("FX_MINOR");
    expect(inferInstrumentCategory("XAUUSD")).toBe("METAL");
    expect(inferInstrumentCategory("NAS100")).toBe("INDEX");
    expect(inferInstrumentCategory("BTCUSD")).toBe("CRYPTO");
    expect(inferInstrumentCategory("USOIL")).toBe("COMMODITY");
    expect(inferInstrumentCategory("EURUSD.pro")).toBe("FX_MAJOR");
    expect(inferInstrumentCategory("WEIRD")).toBe("CUSTOM");
  });

  it("normalizes date shapes and flags ambiguity", () => {
    expect(normalizeDateTime("2026-01-05 10:30:00", "auto")).toMatchObject({
      value: "2026-01-05T10:30",
      ambiguous: false,
    });
    expect(normalizeDateTime("2026.01.05 09:05", "auto").value).toBe("2026-01-05T09:05");
    expect(normalizeDateTime("05/01/2026 10:30", "auto")).toMatchObject({
      value: "2026-01-05T10:30",
      ambiguous: true,
    });
    expect(normalizeDateTime("05/13/2026 10:30", "auto").value).toBe("2026-05-13T10:30");
    expect(normalizeDateTime("05/01/2026 10:30", "month-first").value).toBe("2026-05-01T10:30");
    expect(normalizeDateTime("05/01/2026 10:30", "day-first").value).toBe("2026-01-05T10:30");
    expect(normalizeDateTime("31/02/2026 10:30", "auto").unparsed).toBe(true);
    expect(normalizeDateTime("yesterday", "auto").unparsed).toBe(true);
  });
});

describe("buildMappedCsv", () => {
  const SOURCE = [
    "Ticket,Open Time,Type,Size,Item,Price,S / L,T / P,Close Time,Price,Commission,Swap,Profit",
    '1001,2026.01.05 09:00,buy,0.5,eurusd,1.1000,1.0950,1.1100,2026.01.05 15:30,1.1050,-7.00,-1.20,250.00',
    '1002,2026.01.06 09:00,sell,1,GBPJPY,190.10,,,2026.01.06 12:00,189.90,-4.00,0.00,-200.00',
  ].join("\r\n");

  it("converts broker rows into the Nazbeen template", () => {
    const parsed = parseCsv(SOURCE);
    const mapping = suggestMapping(parsed.headers);
    const mapped = buildMappedCsv(parsed, mapping, OPTIONS);
    const rows = resultRows(mapped.csv);

    expect(mapped.rowCount).toBe(2);
    expect(rows).toHaveLength(2);

    expect(rows[0]).toMatchObject({
      symbol: "EURUSD",
      direction: "BUY",
      status: "CLOSED",
      instrumentCategory: "FX_MAJOR",
      accountCurrency: "USD",
      entryPrice: "1.1000",
      exitPrice: "1.1050",
      lotSize: "0.5",
      openAt: "2026-01-05T09:00",
      closeAt: "2026-01-05T15:30",
      commission: "7.00",
      swap: "1.20",
      netResult: "250.00",
    });

    expect(rows[1]).toMatchObject({
      symbol: "GBPJPY",
      direction: "SELL",
      instrumentCategory: "JPY_QUOTE",
      entryPrice: "190.10",
      exitPrice: "189.90",
      netResult: "-200.00",
      stopLossPrice: "",
      takeProfitPrice: "",
    });
  });

  it("can fold commission and swap into the net result", () => {
    const parsed = parseCsv(SOURCE);
    const mapped = buildMappedCsv(parsed, suggestMapping(parsed.headers), {
      ...OPTIONS,
      netFromComponents: true,
    });
    const rows = resultRows(mapped.csv);
    expect(rows[0]!.netResult).toBe("241.8");
    expect(rows[1]!.netResult).toBe("-204");
    expect(mapped.issues.join(" ")).toMatch(/Profit \+ Commission \+ Swap/);
  });

  it("falls back to the account currency, close-time status and symbol category", () => {
    const parsed = parseCsv(["Symbol,Type,Entry Price,Entry Time", "XAUUSD,buy,2400.50,2026-02-01 08:00"].join("\n"));
    const mapped = buildMappedCsv(parsed, suggestMapping(parsed.headers), {
      ...OPTIONS,
      accountCurrency: "NGN",
    });
    const [row] = resultRows(mapped.csv);
    expect(row).toMatchObject({
      symbol: "XAUUSD",
      instrumentCategory: "METAL",
      status: "OPEN",
      accountCurrency: "NGN",
      openAt: "2026-02-01T08:00",
    });
  });

  it("reports ambiguous dates instead of hiding the assumption", () => {
    const parsed = parseCsv(["Symbol,Type,Entry Price,Entry Time", "EURUSD,buy,1.1,05/01/2026 10:30"].join("\n"));
    const mapped = buildMappedCsv(parsed, suggestMapping(parsed.headers), OPTIONS);
    expect(mapped.issues.join(" ")).toMatch(/day-first/);
  });

  it("lists source columns it could not place", () => {
    const parsed = parseCsv(["Symbol,Type,Entry Price,Entry Time,Broker Note", "EURUSD,buy,1.1,2026-01-05 10:30,hello"].join("\n"));
    const mapped = buildMappedCsv(parsed, suggestMapping(parsed.headers), OPTIONS);
    expect(mapped.unmappedSourceColumns).toEqual(["Broker Note"]);
  });
});
