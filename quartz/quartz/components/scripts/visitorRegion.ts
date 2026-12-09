// ISO 3166-1 codes. Country names come from the browser's locale data.
const countryCodes = "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" ")
const countries = new Map<string, { label: string; stored: string }>()

function country(region: string) {
  const key = region.trim().toLowerCase()
  // ip2region uses "South Korea" regardless of the browser's English region names.
  if (["south korea", "韩国", "kr", "republic of korea", "korea, republic of"].includes(key)) {
    return { label: "韩国", stored: "South Korea" }
  }
  if (!countries.size) {
    const english = new Intl.DisplayNames(["en"], { type: "region" })
    const chinese = new Intl.DisplayNames(["zh-CN"], { type: "region" })
    for (const code of countryCodes) {
      // Domestic IP records use province names, including these regions.
      if (["HK", "MO", "TW"].includes(code)) continue
      const name = english.of(code)!
      const label = chinese.of(code)!
      const value = { label, stored: code === "CN" ? "中国" : name }
      countries.set(name.toLowerCase(), value)
      countries.set(label, value)
    }
  }
  return countries.get(key)
}

export function visitorRegionLabel(raw?: string | null) {
  if (!raw) return "未知区域"
  const match = country(raw)
  return match ? match.label + "＊" : raw
}

export function visitorRegionQuery(input: string) {
  const term = input.trim().replace(/[＊*]$/, "").trim()
  return country(term)?.stored ?? term
}
