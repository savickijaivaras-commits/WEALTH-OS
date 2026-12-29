"use client";

import { saveAsset } from "@/lib/actions/assets";
import {
  saveAccount,
  saveCashBalance,
  saveExchangeRate,
  saveLiability,
  saveOtherAsset,
  savePrice,
} from "@/lib/actions/records";
import { todayIso } from "@/lib/dates";
import {
  ACCOUNT_LABELS,
  ASSET_LABELS,
  currencyOptions,
  LIABILITY_LABELS,
  OTHER_ASSET_LABELS,
  PILLAR_LABELS,
  toOptions,
} from "@/lib/labels";
import {
  accountSchema,
  assetSchema,
  cashBalanceSchema,
  exchangeRateSchema,
  liabilitySchema,
  otherAssetSchema,
  priceSchema,
} from "@/lib/validations/finance";
import { AssetSuggestions } from "./asset-suggestions";
import type { Option } from "./field";
import { RecordDialog, type TriggerProps } from "./record-dialog";
import type { FormValues } from "./record-form";

type EntityProps = TriggerProps & {
  /** Redaguojamas įrašas; be jo kuriamas naujas. */
  record?: { id: string; values: FormValues };
  currency?: string;
};

const half = "col-span-1";
const currencyField = { name: "currency", label: "Valiuta", kind: "select", options: currencyOptions, className: half } as const;

export function AccountDialog({ record, currency = "EUR", ...trigger }: EntityProps) {
  return (
    <RecordDialog
      {...trigger}
      editing={Boolean(record)}
      title={record ? "Redaguoti sąskaitą" : "Nauja sąskaita"}
      schema={accountSchema}
      action={(values) => saveAccount(record?.id ?? null, values)}
      defaultValues={record?.values ?? { name: "", type: "BROKERAGE", institution: "", currency, trackCash: true }}
      fields={[
        { name: "name", label: "Pavadinimas" },
        { name: "type", label: "Tipas", kind: "select", options: toOptions(ACCOUNT_LABELS), className: half },
        currencyField,
        { name: "institution", label: "Įstaiga (nebūtina)" },
        {
          name: "trackCash",
          label: "Pinigų likutį skaičiuoti iš operacijų",
          kind: "checkbox",
          hint: "Tada reikia įvesti ir įmokas. Išjunkite, jei registruojate tik pirkimus arba likutį atnaujinate patys.",
        },
      ]}
    />
  );
}

export function AssetDialog({ record, currency = "EUR", ...trigger }: EntityProps) {
  const isPension = (v: FormValues) => v.type === "PENSION_FUND";
  return (
    <RecordDialog
      {...trigger}
      editing={Boolean(record)}
      title={record ? "Redaguoti turtą" : "Naujas turtas"}
      schema={assetSchema}
      action={(values) => saveAsset(record?.id ?? null, values)}
      defaultValues={
        record?.values ?? { type: "ETF", symbol: "", name: "", currency, isin: "", pillar: "III", manager: "" }
      }
      onFieldChange={(name, value, set) => {
        if (record || name !== "type") return;
        if (value === "BITCOIN") {
          set("symbol", "BTC");
          set("name", "Bitcoin");
        }
      }}
      fields={[
        { name: "type", label: "Tipas", kind: "select", options: toOptions(ASSET_LABELS), className: half },
        currencyField,
        {
          name: "symbol",
          label: "Simbolis",
          hint: "Pvz., VWCE, AAPL, ETH arba savo sugalvotas fondo trumpinys",
          after: (values, set) => record ? null : <AssetSuggestions values={values} set={set} />,
        },
        { name: "name", label: "Pavadinimas" },
        { name: "pillar", label: "Pakopa", kind: "select", options: toOptions(PILLAR_LABELS), className: half, when: isPension },
        { name: "manager", label: "Pensijų bendrovė", className: half, when: isPension },
        { name: "isin", label: "ISIN (akcijų ir ETF kainoms gauti internetu)", when: (v) => v.type !== "BITCOIN" && v.type !== "CRYPTO" },
      ]}
    />
  );
}

export function CashBalanceDialog({ accounts, currency = "EUR", ...trigger }: EntityProps & { accounts: readonly Option[] }) {
  return (
    <RecordDialog
      {...trigger}
      title="Pinigų likutis"
      description="Likutis galioja nurodytos dienos pabaigoje. Tą dieną ir anksčiau atliktos operacijos jau laikomos įskaitytomis."
      schema={cashBalanceSchema}
      action={(values) => saveCashBalance(null, values)}
      defaultValues={{ accountId: accounts[0]?.value ?? "", currency, balance: "", asOf: todayIso() }}
      fields={[
        { name: "accountId", label: "Sąskaita", kind: "select", options: accounts },
        { name: "balance", label: "Likutis", kind: "decimal", className: half },
        currencyField,
        { name: "asOf", label: "Data", kind: "date" },
      ]}
    />
  );
}

export function PriceDialog({
  assets,
  currency = "EUR",
  ...trigger
}: EntityProps & { assets: readonly (Option & { currency: string })[] }) {
  return (
    <RecordDialog
      {...trigger}
      title="Rinkos kaina"
      description="Vieno vieneto kaina. Tos pačios dienos kaina bus pakeista."
      schema={priceSchema}
      action={(values) => savePrice(null, values)}
      defaultValues={{
        assetId: assets[0]?.value ?? "",
        price: "",
        currency: assets[0]?.currency ?? currency,
        priceDate: todayIso(),
      }}
      onFieldChange={(name, value, set) => {
        const asset = name === "assetId" && assets.find((a) => a.value === value);
        if (asset) set("currency", asset.currency);
      }}
      fields={[
        { name: "assetId", label: "Turtas", kind: "select", options: assets },
        { name: "price", label: "Kaina", kind: "decimal", className: half },
        currencyField,
        { name: "priceDate", label: "Data", kind: "date" },
      ]}
    />
  );
}

export function ExchangeRateDialog({ baseCurrency, ...trigger }: TriggerProps & { baseCurrency: string }) {
  const options = currencyOptions.filter((o) => o.value !== baseCurrency);
  return (
    <RecordDialog
      {...trigger}
      title="Valiutos kursas"
      schema={exchangeRateSchema}
      action={(values) => saveExchangeRate(null, values)}
      defaultValues={{ fromCurrency: options[0]!.value, rate: "", rateDate: todayIso() }}
      fields={[
        { name: "fromCurrency", label: "Valiuta", kind: "select", options, className: half },
        {
          name: "rate",
          label: (v) => `1 ${v.fromCurrency} = ? ${baseCurrency}`,
          kind: "decimal",
          className: half,
        },
        { name: "rateDate", label: "Data", kind: "date" },
      ]}
    />
  );
}

export function OtherAssetDialog({ record, currency = "EUR", ...trigger }: EntityProps) {
  return (
    <RecordDialog
      {...trigger}
      editing={Boolean(record)}
      title={record ? "Redaguoti turtą" : "Auksas-Numizmatika"}
      schema={otherAssetSchema}
      action={(values) => saveOtherAsset(record?.id ?? null, values)}
      onFieldChange={(name, _value, set) => {
        // Nauja vertė paprastai reiškia šios dienos įvertinimą; kitaip ji perrašytų ankstesnį.
        if (record && name === "value") set("valuedAt", todayIso());
      }}
      defaultValues={record?.values ?? { name: "", category: "PRECIOUS_METAL", value: "", currency, valuedAt: todayIso(), purchaseCost: "", purchasedAt: "", note: "" }}
      fields={[
        { name: "name", label: "Pavadinimas" },
        { name: "category", label: "Kategorija", kind: "select", options: toOptions(OTHER_ASSET_LABELS) },
        { name: "value", label: "Dabartinė vertė", kind: "decimal", className: half },
        currencyField,
        { name: "valuedAt", label: "Įvertinimo data", kind: "date", hint: record && "Su nauja data ankstesnė vertė lieka istorijoje." },
        { name: "purchaseCost", label: "Pirkimo suma (nebūtina)", kind: "decimal", className: half, hint: "Ta pačia valiuta kaip vertė." },
        { name: "purchasedAt", label: "Pirkimo data (nebūtina)", kind: "date", className: half },
        { name: "note", label: "Pastaba (nebūtina)" },
      ]}
    />
  );
}

export function LiabilityDialog({ record, currency = "EUR", ...trigger }: EntityProps) {
  return (
    <RecordDialog
      {...trigger}
      editing={Boolean(record)}
      title={record ? "Redaguoti įsipareigojimą" : "Naujas įsipareigojimas"}
      schema={liabilitySchema}
      action={(values) => saveLiability(record?.id ?? null, values)}
      defaultValues={
        record?.values ?? { name: "", category: "MORTGAGE", balance: "", currency, interestRate: "", asOf: todayIso() }
      }
      fields={[
        { name: "name", label: "Pavadinimas" },
        { name: "category", label: "Kategorija", kind: "select", options: toOptions(LIABILITY_LABELS) },
        { name: "balance", label: "Likusi skola", kind: "decimal", className: half },
        currencyField,
        { name: "interestRate", label: "Palūkanos, %", kind: "decimal", className: half },
        { name: "asOf", label: "Likučio data", kind: "date", className: half },
      ]}
    />
  );
}
