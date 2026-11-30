import { offeringLength, offeringLimit } from "@/lib/offerings";
import "./offerings-fields.css";

export default function OfferingsFields({ id, selected, suggestions = [], error }: {
  id: string;
  selected: string[];
  suggestions?: readonly string[];
  error?: string;
}) {
  return (
    <fieldset className="offering-fields" aria-describedby={id + "-hint" + (error ? " " + id + "-error" : "")}>
      <legend>چه کالا یا خدماتی ارائه می‌کنی؟ <small>اختیاری</small></legend>
      <p id={id + "-hint"}>این موارد روی صفحه‌ات میاد تا مردم از راه جست‌وجو پیدات کنن.</p>
      <input type="hidden" name="offerings_present" value="yes" />
      {suggestions.length > 0 && <div className="offering-options">
        {suggestions.map(label => <label key={label}>
          <input type="checkbox" name="offerings" value={label} defaultChecked={selected.includes(label)} />
          {label}
        </label>)}
      </div>}
      <label htmlFor={id}>{suggestions.length ? "موارد دیگر" : "نام کالا یا خدمت"}</label>
      <textarea id={id} rows={2} name="offering_extra" maxLength={offeringLimit * (offeringLength + 1)}
        placeholder={suggestions.length ? "مثلاً لباس مهمونی بچگانه" : "مثلاً شلوار سوارکاری، کلاه سوارکاری"}
        defaultValue={selected.filter(label => !suggestions.includes(label)).join("\n")}
        aria-invalid={error ? true : undefined} aria-describedby={id + "-format"} />
      <p id={id + "-format"}>هر مورد رو در خط جدا یا با ویرگول بنویس. تا ۱۲ مورد.</p>
      {error && <p id={id + "-error"} className="offering-error" role="alert">{error}</p>}
    </fieldset>
  );
}
