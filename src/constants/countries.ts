export interface Country {
  name: string;
  flag: string;
  /** Canonical ISO 3166-1 alpha-2 code used by phone inputs, storage, and backend sync */
  code: string;
  /** Clean 3-letter uppercase display label shown in the country selector grid */
  displayCode: string;
  /** Optional common aliases for live search (e.g., UK, UAE, Holland) */
  aliases?: string[];
}

const ALL_COUNTRIES: Country[] = [
  { name: 'Afghanistan', flag: '🇦🇫', code: 'AF', displayCode: 'AFG' },
  { name: 'Albania', flag: '🇦🇱', code: 'AL', displayCode: 'ALB' },
  { name: 'Algeria', flag: '🇩🇿', code: 'DZ', displayCode: 'DZA' },
  { name: 'Andorra', flag: '🇦🇩', code: 'AD', displayCode: 'AND' },
  { name: 'Angola', flag: '🇦🇴', code: 'AO', displayCode: 'AGO' },
  { name: 'Antigua and Barbuda', flag: '🇦🇬', code: 'AG', displayCode: 'ATG' },
  { name: 'Argentina', flag: '🇦🇷', code: 'AR', displayCode: 'ARG' },
  { name: 'Armenia', flag: '🇦🇲', code: 'AM', displayCode: 'ARM' },
  { name: 'Australia', flag: '🇦🇺', code: 'AU', displayCode: 'AUS', aliases: ['AUD'] },
  { name: 'Austria', flag: '🇦🇹', code: 'AT', displayCode: 'AUT' },
  { name: 'Azerbaijan', flag: '🇦🇿', code: 'AZ', displayCode: 'AZE' },
  { name: 'Bahamas', flag: '🇧🇸', code: 'BS', displayCode: 'BHS' },
  { name: 'Bahrain', flag: '🇧🇭', code: 'BH', displayCode: 'BHR' },
  { name: 'Bangladesh', flag: '🇧🇩', code: 'BD', displayCode: 'BGD' },
  { name: 'Barbados', flag: '🇧🇧', code: 'BB', displayCode: 'BRB' },
  { name: 'Belarus', flag: '🇧🇾', code: 'BY', displayCode: 'BLR' },
  { name: 'Belgium', flag: '🇧🇪', code: 'BE', displayCode: 'BEL' },
  { name: 'Belize', flag: '🇧🇿', code: 'BZ', displayCode: 'BLZ' },
  { name: 'Benin', flag: '🇧🇯', code: 'BJ', displayCode: 'BEN' },
  { name: 'Bhutan', flag: '🇧🇹', code: 'BT', displayCode: 'BTN' },
  { name: 'Bolivia', flag: '🇧🇴', code: 'BO', displayCode: 'BOL' },
  { name: 'Bosnia and Herzegovina', flag: '🇧🇦', code: 'BA', displayCode: 'BIH' },
  { name: 'Botswana', flag: '🇧🇼', code: 'BW', displayCode: 'BWA' },
  { name: 'Brazil', flag: '🇧🇷', code: 'BR', displayCode: 'BRA' },
  { name: 'Brunei', flag: '🇧🇳', code: 'BN', displayCode: 'BRN' },
  { name: 'Bulgaria', flag: '🇧🇬', code: 'BG', displayCode: 'BGR' },
  { name: 'Burkina Faso', flag: '🇧🇫', code: 'BF', displayCode: 'BFA' },
  { name: 'Burundi', flag: '🇧🇮', code: 'BI', displayCode: 'BDI' },
  { name: 'Cabo Verde', flag: '🇨🇻', code: 'CV', displayCode: 'CPV', aliases: ['Cape Verde'] },
  { name: 'Cambodia', flag: '🇰🇭', code: 'KH', displayCode: 'KHM' },
  { name: 'Cameroon', flag: '🇨🇲', code: 'CM', displayCode: 'CMR' },
  { name: 'Canada', flag: '🇨🇦', code: 'CA', displayCode: 'CAD', aliases: ['CAN'] },
  { name: 'Central African Republic', flag: '🇨🇫', code: 'CF', displayCode: 'CAF' },
  { name: 'Chad', flag: '🇹🇩', code: 'TD', displayCode: 'TCD' },
  { name: 'Chile', flag: '🇨🇱', code: 'CL', displayCode: 'CHL' },
  { name: 'China', flag: '🇨🇳', code: 'CN', displayCode: 'CHN' },
  { name: 'Colombia', flag: '🇨🇴', code: 'CO', displayCode: 'COL' },
  { name: 'Comoros', flag: '🇰🇲', code: 'KM', displayCode: 'COM' },
  { name: 'Congo', flag: '🇨🇬', code: 'CG', displayCode: 'COG' },
  { name: 'Costa Rica', flag: '🇨🇷', code: 'CR', displayCode: 'CRI' },
  { name: 'Croatia', flag: '🇭🇷', code: 'HR', displayCode: 'HRV' },
  { name: 'Cuba', flag: '🇨🇺', code: 'CU', displayCode: 'CUB' },
  { name: 'Cyprus', flag: '🇨🇾', code: 'CY', displayCode: 'CYP' },
  { name: 'Czechia', flag: '🇨🇿', code: 'CZ', displayCode: 'CZE', aliases: ['Czech Republic'] },
  { name: 'Denmark', flag: '🇩🇰', code: 'DK', displayCode: 'DNK' },
  { name: 'Djibouti', flag: '🇩🇯', code: 'DJ', displayCode: 'DJI' },
  { name: 'Dominica', flag: '🇩🇲', code: 'DM', displayCode: 'DMA' },
  { name: 'Dominican Republic', flag: '🇩🇴', code: 'DO', displayCode: 'DOM' },
  { name: 'Ecuador', flag: '🇪🇨', code: 'EC', displayCode: 'ECU' },
  { name: 'Egypt', flag: '🇪🇬', code: 'EG', displayCode: 'EGY' },
  { name: 'El Salvador', flag: '🇸🇻', code: 'SV', displayCode: 'SLV' },
  { name: 'Equatorial Guinea', flag: '🇬🇶', code: 'GQ', displayCode: 'GNQ' },
  { name: 'Eritrea', flag: '🇪🇷', code: 'ER', displayCode: 'ERI' },
  { name: 'Estonia', flag: '🇪🇪', code: 'EE', displayCode: 'EST' },
  { name: 'Eswatini', flag: '🇸🇿', code: 'SZ', displayCode: 'SWZ', aliases: ['Swaziland'] },
  { name: 'Ethiopia', flag: '🇪🇹', code: 'ET', displayCode: 'ETH' },
  { name: 'Fiji', flag: '🇫🇯', code: 'FJ', displayCode: 'FJI' },
  { name: 'Finland', flag: '🇫🇮', code: 'FI', displayCode: 'FIN' },
  { name: 'France', flag: '🇫🇷', code: 'FR', displayCode: 'FRA' },
  { name: 'Gabon', flag: '🇬🇦', code: 'GA', displayCode: 'GAB' },
  { name: 'Gambia', flag: '🇬🇲', code: 'GM', displayCode: 'GMB' },
  { name: 'Georgia', flag: '🇬🇪', code: 'GE', displayCode: 'GEO' },
  { name: 'Germany', flag: '🇩🇪', code: 'DE', displayCode: 'DEU' },
  { name: 'Ghana', flag: '🇬🇭', code: 'GH', displayCode: 'GHA' },
  { name: 'Greece', flag: '🇬🇷', code: 'GR', displayCode: 'GRC' },
  { name: 'Grenada', flag: '🇬🇩', code: 'GD', displayCode: 'GRD' },
  { name: 'Guatemala', flag: '🇬🇹', code: 'GT', displayCode: 'GTM' },
  { name: 'Guinea', flag: '🇬🇳', code: 'GN', displayCode: 'GIN' },
  { name: 'Guinea-Bissau', flag: '🇬🇼', code: 'GW', displayCode: 'GNB' },
  { name: 'Guyana', flag: '🇬🇾', code: 'GY', displayCode: 'GUY' },
  { name: 'Haiti', flag: '🇭🇹', code: 'HT', displayCode: 'HTI' },
  { name: 'Honduras', flag: '🇭🇳', code: 'HN', displayCode: 'HND' },
  { name: 'Hungary', flag: '🇭🇺', code: 'HU', displayCode: 'HUN' },
  { name: 'Iceland', flag: '🇮🇸', code: 'IS', displayCode: 'ISL' },
  { name: 'India', flag: '🇮🇳', code: 'IN', displayCode: 'IND' },
  { name: 'Indonesia', flag: '🇮🇩', code: 'ID', displayCode: 'IDN' },
  { name: 'Iran', flag: '🇮🇷', code: 'IR', displayCode: 'IRN' },
  { name: 'Iraq', flag: '🇮🇶', code: 'IQ', displayCode: 'IRQ' },
  { name: 'Ireland', flag: '🇮🇪', code: 'IE', displayCode: 'IRL' },
  { name: 'Israel', flag: '🇮🇱', code: 'IL', displayCode: 'ISR' },
  { name: 'Italy', flag: '🇮🇹', code: 'IT', displayCode: 'ITA' },
  { name: 'Jamaica', flag: '🇯🇲', code: 'JM', displayCode: 'JAM' },
  { name: 'Japan', flag: '🇯🇵', code: 'JP', displayCode: 'JPN' },
  { name: 'Jordan', flag: '🇯🇴', code: 'JO', displayCode: 'JOR' },
  { name: 'Kazakhstan', flag: '🇰🇿', code: 'KZ', displayCode: 'KAZ' },
  { name: 'Kenya', flag: '🇰🇪', code: 'KE', displayCode: 'KEN' },
  { name: 'Kiribati', flag: '🇰🇮', code: 'KI', displayCode: 'KIR' },
  { name: 'Kuwait', flag: '🇰🇼', code: 'KW', displayCode: 'KWT' },
  { name: 'Kyrgyzstan', flag: '🇰🇬', code: 'KG', displayCode: 'KGZ' },
  { name: 'Laos', flag: '🇱🇦', code: 'LA', displayCode: 'LAO' },
  { name: 'Latvia', flag: '🇱🇻', code: 'LV', displayCode: 'LVA' },
  { name: 'Lebanon', flag: '🇱🇧', code: 'LB', displayCode: 'LBN' },
  { name: 'Lesotho', flag: '🇱🇸', code: 'LS', displayCode: 'LSO' },
  { name: 'Liberia', flag: '🇱🇷', code: 'LR', displayCode: 'LBR' },
  { name: 'Libya', flag: '🇱🇾', code: 'LY', displayCode: 'LBY' },
  { name: 'Liechtenstein', flag: '🇱🇮', code: 'LI', displayCode: 'LIE' },
  { name: 'Lithuania', flag: '🇱🇹', code: 'LT', displayCode: 'LTU' },
  { name: 'Luxembourg', flag: '🇱🇺', code: 'LU', displayCode: 'LUX' },
  { name: 'Madagascar', flag: '🇲🇬', code: 'MG', displayCode: 'MDG' },
  { name: 'Malawi', flag: '🇲🇼', code: 'MW', displayCode: 'MWI' },
  { name: 'Malaysia', flag: '🇲🇾', code: 'MY', displayCode: 'MYS' },
  { name: 'Maldives', flag: '🇲🇻', code: 'MV', displayCode: 'MDV' },
  { name: 'Mali', flag: '🇲🇱', code: 'ML', displayCode: 'MLI' },
  { name: 'Malta', flag: '🇲🇹', code: 'MT', displayCode: 'MLT' },
  { name: 'Marshall Islands', flag: '🇲🇭', code: 'MH', displayCode: 'MHL' },
  { name: 'Mauritania', flag: '🇲🇷', code: 'MR', displayCode: 'MRT' },
  { name: 'Mauritius', flag: '🇲🇺', code: 'MU', displayCode: 'MUS' },
  { name: 'Mexico', flag: '🇲🇽', code: 'MX', displayCode: 'MEX' },
  { name: 'Micronesia', flag: '🇫🇲', code: 'FM', displayCode: 'FSM' },
  { name: 'Moldova', flag: '🇲🇩', code: 'MD', displayCode: 'MDA' },
  { name: 'Monaco', flag: '🇲🇨', code: 'MC', displayCode: 'MCO' },
  { name: 'Mongolia', flag: '🇲🇳', code: 'MN', displayCode: 'MNG' },
  { name: 'Montenegro', flag: '🇲🇪', code: 'ME', displayCode: 'MNE' },
  { name: 'Morocco', flag: '🇲🇦', code: 'MA', displayCode: 'MAR' },
  { name: 'Mozambique', flag: '🇲🇿', code: 'MZ', displayCode: 'MOZ' },
  { name: 'Myanmar', flag: '🇲🇲', code: 'MM', displayCode: 'MMR', aliases: ['Burma'] },
  { name: 'Namibia', flag: '🇳🇦', code: 'NA', displayCode: 'NAM' },
  { name: 'Nauru', flag: '🇳🇷', code: 'NR', displayCode: 'NRU' },
  { name: 'Nepal', flag: '🇳🇵', code: 'NP', displayCode: 'NPL' },
  { name: 'Netherlands', flag: '🇳🇱', code: 'NL', displayCode: 'NLD', aliases: ['Holland'] },
  { name: 'New Zealand', flag: '🇳🇿', code: 'NZ', displayCode: 'NZL' },
  { name: 'Nicaragua', flag: '🇳🇮', code: 'NI', displayCode: 'NIC' },
  { name: 'Niger', flag: '🇳🇪', code: 'NE', displayCode: 'NER' },
  { name: 'Nigeria', flag: '🇳🇬', code: 'NG', displayCode: 'NGA' },
  { name: 'North Korea', flag: '🇰🇵', code: 'KP', displayCode: 'PRK' },
  { name: 'North Macedonia', flag: '🇲🇰', code: 'MK', displayCode: 'MKD' },
  { name: 'Norway', flag: '🇳🇴', code: 'NO', displayCode: 'NOR' },
  { name: 'Oman', flag: '🇴🇲', code: 'OM', displayCode: 'OMN' },
  { name: 'Pakistan', flag: '🇵🇰', code: 'PK', displayCode: 'PAK' },
  { name: 'Palau', flag: '🇵🇼', code: 'PW', displayCode: 'PLW' },
  { name: 'Panama', flag: '🇵🇦', code: 'PA', displayCode: 'PAN' },
  { name: 'Papua New Guinea', flag: '🇵🇬', code: 'PG', displayCode: 'PNG' },
  { name: 'Paraguay', flag: '🇵🇾', code: 'PY', displayCode: 'PRY' },
  { name: 'Peru', flag: '🇵🇪', code: 'PE', displayCode: 'PER' },
  { name: 'Philippines', flag: '🇵🇭', code: 'PH', displayCode: 'PHL' },
  { name: 'Poland', flag: '🇵🇱', code: 'PL', displayCode: 'POL' },
  { name: 'Portugal', flag: '🇵🇹', code: 'PT', displayCode: 'PRT' },
  { name: 'Qatar', flag: '🇶🇦', code: 'QA', displayCode: 'QAT' },
  { name: 'Romania', flag: '🇷🇴', code: 'RO', displayCode: 'ROU' },
  { name: 'Russia', flag: '🇷🇺', code: 'RU', displayCode: 'RUS' },
  { name: 'Rwanda', flag: '🇷🇼', code: 'RW', displayCode: 'RWA' },
  { name: 'Saint Kitts and Nevis', flag: '🇰🇳', code: 'KN', displayCode: 'KNA' },
  { name: 'Saint Lucia', flag: '🇱🇨', code: 'LC', displayCode: 'LCA' },
  { name: 'Saint Vincent and the Grenadines', flag: '🇻🇨', code: 'VC', displayCode: 'VCT' },
  { name: 'Samoa', flag: '🇼🇸', code: 'WS', displayCode: 'WSM' },
  { name: 'San Marino', flag: '🇸🇲', code: 'SM', displayCode: 'SMR' },
  { name: 'Sao Tome and Principe', flag: '🇸🇹', code: 'ST', displayCode: 'STP' },
  { name: 'Saudi Arabia', flag: '🇸🇦', code: 'SA', displayCode: 'SAU' },
  { name: 'Senegal', flag: '🇸🇳', code: 'SN', displayCode: 'SEN' },
  { name: 'Serbia', flag: '🇷🇸', code: 'RS', displayCode: 'SRB' },
  { name: 'Seychelles', flag: '🇸🇨', code: 'SC', displayCode: 'SYC' },
  { name: 'Sierra Leone', flag: '🇸🇱', code: 'SL', displayCode: 'SLE' },
  { name: 'Singapore', flag: '🇸🇬', code: 'SG', displayCode: 'SGP' },
  { name: 'Slovakia', flag: '🇸🇰', code: 'SK', displayCode: 'SVK' },
  { name: 'Slovenia', flag: '🇸🇮', code: 'SI', displayCode: 'SVN' },
  { name: 'Solomon Islands', flag: '🇸🇧', code: 'SB', displayCode: 'SLB' },
  { name: 'Somalia', flag: '🇸🇴', code: 'SO', displayCode: 'SOM' },
  { name: 'South Africa', flag: '🇿🇦', code: 'ZA', displayCode: 'ZAF' },
  { name: 'South Korea', flag: '🇰🇷', code: 'KR', displayCode: 'KOR' },
  { name: 'South Sudan', flag: '🇸🇸', code: 'SS', displayCode: 'SSD' },
  { name: 'Spain', flag: '🇪🇸', code: 'ES', displayCode: 'ESP' },
  { name: 'Sri Lanka', flag: '🇱🇰', code: 'LK', displayCode: 'LKA' },
  { name: 'Sudan', flag: '🇸🇩', code: 'SD', displayCode: 'SDN' },
  { name: 'Suriname', flag: '🇸🇷', code: 'SR', displayCode: 'SUR' },
  { name: 'Sweden', flag: '🇸🇪', code: 'SE', displayCode: 'SWE' },
  { name: 'Switzerland', flag: '🇨🇭', code: 'CH', displayCode: 'CHE' },
  { name: 'Syria', flag: '🇸🇾', code: 'SY', displayCode: 'SYR' },
  { name: 'Taiwan', flag: '🇹🇼', code: 'TW', displayCode: 'TWN' },
  { name: 'Tajikistan', flag: '🇹🇯', code: 'TJ', displayCode: 'TJK' },
  { name: 'Tanzania', flag: '🇹🇿', code: 'TZ', displayCode: 'TZA' },
  { name: 'Thailand', flag: '🇹🇭', code: 'TH', displayCode: 'THA' },
  { name: 'Timor-Leste', flag: '🇹🇱', code: 'TL', displayCode: 'TLS', aliases: ['East Timor'] },
  { name: 'Togo', flag: '🇹🇬', code: 'TG', displayCode: 'TGO' },
  { name: 'Tonga', flag: '🇹🇴', code: 'TO', displayCode: 'TON' },
  { name: 'Trinidad and Tobago', flag: '🇹🇹', code: 'TT', displayCode: 'TTO' },
  { name: 'Tunisia', flag: '🇹🇳', code: 'TN', displayCode: 'TUN' },
  { name: 'Turkey', flag: '🇹🇷', code: 'TR', displayCode: 'TUR', aliases: ['Turkiye'] },
  { name: 'Turkmenistan', flag: '🇹🇲', code: 'TM', displayCode: 'TKM' },
  { name: 'Tuvalu', flag: '🇹🇻', code: 'TV', displayCode: 'TUV' },
  { name: 'Uganda', flag: '🇺🇬', code: 'UG', displayCode: 'UGA' },
  { name: 'Ukraine', flag: '🇺🇦', code: 'UA', displayCode: 'UKR' },
  { name: 'United Arab Emirates', flag: '🇦🇪', code: 'AE', displayCode: 'ARE', aliases: ['UAE', 'Emirates'] },
  { name: 'United Kingdom', flag: '🇬🇧', code: 'GB', displayCode: 'GBR', aliases: ['UK', 'Britain', 'Great Britain', 'England'] },
  { name: 'United States', flag: '🇺🇸', code: 'US', displayCode: 'USA', aliases: ['America', 'United States of America'] },
  { name: 'Uruguay', flag: '🇺🇾', code: 'UY', displayCode: 'URY' },
  { name: 'Uzbekistan', flag: '🇺🇿', code: 'UZ', displayCode: 'UZB' },
  { name: 'Vanuatu', flag: '🇻🇺', code: 'VU', displayCode: 'VUT' },
  { name: 'Venezuela', flag: '🇻🇪', code: 'VE', displayCode: 'VEN' },
  { name: 'Vietnam', flag: '🇻🇳', code: 'VN', displayCode: 'VNM' },
  { name: 'Yemen', flag: '🇾🇪', code: 'YE', displayCode: 'YEM' },
  { name: 'Zambia', flag: '🇿🇲', code: 'ZM', displayCode: 'ZMB' },
  { name: 'Zimbabwe', flag: '🇿🇼', code: 'ZW', displayCode: 'ZWE' }
];

const PRIORITY_COUNTRY_CODES = ['US', 'CA', 'GB', 'AU', 'CH', 'FR', 'AE'] as const;

const PRIORITY_COUNTRIES: Country[] = PRIORITY_COUNTRY_CODES
  .map((code) => ALL_COUNTRIES.find((c) => c.code === code))
  .filter((c): c is Country => Boolean(c));

const PRIORITY_CODE_SET = new Set<string>(PRIORITY_COUNTRY_CODES);

const REMAINING_COUNTRIES_ALPHABETICAL: Country[] = ALL_COUNTRIES
  .filter((c) => !PRIORITY_CODE_SET.has(c.code))
  .sort((a, b) => a.name.localeCompare(b.name, 'en'));

export const COUNTRIES: Country[] = [
  ...PRIORITY_COUNTRIES,
  ...REMAINING_COUNTRIES_ALPHABETICAL,
];

/**
 * Case-insensitive live country search matching full name, partial name,
 * 3-letter display code (e.g. CAD, NGA, USA), ISO-2 code (CA, NG, US), and aliases.
 * Prioritizes prefix matches before substring matches while keeping each tier sorted.
 */
export function filterCountries(query: string): Country[] {
  const term = query.trim().toLowerCase();
  if (!term) return COUNTRIES;

  const exactMatches: Country[] = [];
  const prefixMatches: Country[] = [];
  const substringMatches: Country[] = [];

  for (const country of COUNTRIES) {
    const nameLower = country.name.toLowerCase();
    const displayLower = country.displayCode.toLowerCase();
    const codeLower = country.code.toLowerCase();
    const aliasesLower = country.aliases?.map((a) => a.toLowerCase()) ?? [];

    const isExact =
      nameLower === term ||
      displayLower === term ||
      codeLower === term ||
      aliasesLower.includes(term);

    if (isExact) {
      exactMatches.push(country);
      continue;
    }

    const isPrefix =
      nameLower.startsWith(term) ||
      displayLower.startsWith(term) ||
      codeLower.startsWith(term) ||
      aliasesLower.some((a) => a.startsWith(term));

    if (isPrefix) {
      prefixMatches.push(country);
      continue;
    }

    const isSubstring =
      nameLower.includes(term) ||
      displayLower.includes(term) ||
      codeLower.includes(term) ||
      aliasesLower.some((a) => a.includes(term));

    if (isSubstring) {
      substringMatches.push(country);
    }
  }

  return [...exactMatches, ...prefixMatches, ...substringMatches];
}

export function findCountryByCodeOrName(value?: string | null): Country | undefined {
  if (!value) return undefined;
  const normalized = value.trim().toLowerCase();
  if (!normalized) return undefined;

  return COUNTRIES.find(
    (c) =>
      c.code.toLowerCase() === normalized ||
      c.displayCode.toLowerCase() === normalized ||
      c.name.toLowerCase() === normalized ||
      Boolean(c.aliases?.some((a) => a.toLowerCase() === normalized))
  );
}

export function getCountryDisplayCode(codeOrName?: string | null): string {
  const found = findCountryByCodeOrName(codeOrName);
  if (found) return found.displayCode;
  return (codeOrName || '').trim().toUpperCase();
}
