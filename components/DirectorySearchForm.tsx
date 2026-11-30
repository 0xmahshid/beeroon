"use client";

import { useState } from "react";
import type { City } from "@/lib/types";
import type { InstallmentFilter } from "@/lib/installments";

export default function DirectorySearchForm({ cities, city, query = "", neighborhood, installment }: { cities: City[]; city: City; query?: string; neighborhood?: string; installment?: InstallmentFilter }) {
  const [selectedCity, setSelectedCity] = useState(city.slug);

  return (
    <form className="directory-search" action="/search" method="get" role="search">
      <label className="directory-search-term">
        <span>اسم یا نوع کسب‌وکار</span>
        <input type="search" name="q" defaultValue={query} maxLength={120} placeholder="مثلاً کافه، دندان‌پزشک یا گل‌فروشی" />
      </label>
      <label>
        <span>کدوم شهر؟</span>
        <select name="city" value={selectedCity} onChange={(event) => setSelectedCity(event.target.value)}>
          {cities.map((choice) => <option value={choice.slug} key={choice.id}>{choice.name}</option>)}
        </select>
      </label>
      {neighborhood && selectedCity === city.slug && <input name="neighborhood" value={neighborhood} type="hidden" />}
      {installment && <input name="installment" value={installment} type="hidden" />}
      <button type="submit" className="directory-button directory-primary">جست‌وجو <span aria-hidden="true">←</span></button>
    </form>
  );
}
