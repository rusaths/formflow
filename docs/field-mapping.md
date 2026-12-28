# EMIS Field Mapping Specification

Target portal: `https://sis.emis.moe.gov.lk/`

## Dependent Dropdown Chains

1. **Birth Location**: `birthProvince` -> `birthDistrict` -> `birthDivisionalSecretariat`
2. **Residential Location**: `province` -> `district` -> `divisionalSecretariat` -> `gramaNiladhariDivision`

The filling engine selects the parent option, waits for dependent options to finish loading, selects the exact verified child option, and verifies the resulting value before advancing. Ambiguous matches require explicit staff selection.
