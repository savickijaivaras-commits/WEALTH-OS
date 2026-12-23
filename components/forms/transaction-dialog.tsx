"use client";

import { saveTransaction } from "@/lib/actions/transactions";
import { todayIso } from "@/lib/dates";
import { currencyOptions, toOptions, TRANSACTION_LABELS } from "@/lib/labels";
import { transactionSchema } from "@/lib/validations/finance";
import type { Option } from "./field";
import { RecordDialog, type TriggerProps } from "./record-dialog";
import type { FormValues } from "./record-form";

export interface TransactionOptions {
  accounts: readonly Option[];
  assets: readonly (Option & { currency: string })[];
  baseCurrency: string;
}

const half = "col-span-1";
const is =
  (...types: string[]) =>
  (v: FormValues) =>
    types.includes(String(v.type));
const isTrade = is("BUY", "SELL");
const adjustsAsset = (v: FormValues) => v.type === "ADJUSTMENT" && Boolean(v.assetId);

const AMOUNT_LABELS: Record<string, string> = {
  DIVIDEND: "Suma prieš mokesčius",
  ADJUSTMENT: "Likučio pokytis (+/−)",
};

export function TransactionDialog({
  accounts,
  assets,
  baseCurrency,
  record,
  assetId = "",
  ...trigger
}: TransactionOptions & TriggerProps & { record?: { id: string; values: FormValues }; assetId?: string }) {
  const defaultCurrency = assets.find((a) => a.value === assetId)?.currency ?? baseCurrency;
  return (
    <RecordDialog
      {...trigger}
      editing={Boolean(record)}
      title={record ? "Redaguoti operaciją" : "Nauja operacija"}
      schema={transactionSchema}
      action={(values) => saveTransaction(record?.id ?? null, values)}
      defaultValues={
        record?.values ?? {
          type: "BUY",
          tradeDate: todayIso(),
          accountId: accounts[0]?.value ?? "",
          assetId,
          quantity: "",
          price: "",
          amount: "",
          currency: defaultCurrency,
          fee: "",
          tax: "",
          fxRate: "",
          note: "",
        }
      }
      onFieldChange={(name, value, set) => {
        const asset = name === "assetId" && assets.find((a) => a.value === value);
        if (asset) set("currency", asset.currency);
      }}
      fields={[
        { name: "type", label: "Operacija", kind: "select", options: toOptions(TRANSACTION_LABELS), className: half },
        { name: "tradeDate", label: "Data", kind: "date", className: half },
        { name: "accountId", label: "Sąskaita", kind: "select", options: accounts },
        {
          name: "assetId",
          label: (v) => (v.type === "FEE" || v.type === "ADJUSTMENT" ? "Turtas (nebūtina)" : "Turtas"),
          kind: "select",
          options: [{ value: "", label: "Nepasirinkta" }, ...assets],
          when: (v) => v.type !== "DEPOSIT" && v.type !== "WITHDRAWAL",
          hint: (v) =>
            v.type === "ADJUSTMENT"
              ? "Pasirinkus turtą koreguojamas jo kiekis, nepasirinkus – pinigų likutis."
              : undefined,
        },
        {
          name: "quantity",
          label: (v) => (v.type === "ADJUSTMENT" ? "Kiekio pokytis" : "Kiekis"),
          kind: "decimal",
          className: half,
          when: (v) => isTrade(v) || adjustsAsset(v),
          hint: (v) =>
            v.type === "ADJUSTMENT" ? "Po akcijų padalijimo įveskite pridėtus vienetus ir atnaujinkite kainą." : undefined,
        },
        { name: "price", label: "Vieneto kaina", kind: "decimal", className: half, when: isTrade },
        {
          name: "amount",
          label: (v) => (adjustsAsset(v) ? "Savikainos pokytis" : (AMOUNT_LABELS[String(v.type)] ?? "Suma")),
          kind: "decimal",
          className: half,
          when: (v) => !isTrade(v),
        },
        { name: "currency", label: "Valiuta", kind: "select", options: currencyOptions, className: half },
        {
          name: "fee",
          label: "Komisiniai",
          kind: "decimal",
          className: half,
          when: is("BUY", "SELL", "DEPOSIT", "WITHDRAWAL", "DIVIDEND"),
        },
        { name: "tax", label: "Išskaityti mokesčiai", kind: "decimal", className: half, when: is("DIVIDEND") },
        {
          name: "fxRate",
          label: (v) => `Kursas: 1 ${v.currency} = ? ${baseCurrency}`,
          kind: "decimal",
          when: (v) => v.currency !== baseCurrency,
          hint: "Palikus tuščią, bus naudojamas iki 7 d. senumo išsaugotas kursas.",
        },
        { name: "note", label: "Pastaba (nebūtina)" },
      ]}
    />
  );
}
