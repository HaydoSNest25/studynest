// Occupancy agreement, version 1 (D-075), for boarding houses and student residences.
// DRAFT WORDING by StudyNest, NOT reviewed by a lawyer; marked DRAFT until staff record
// a lawyer's approval in Admin > Agreements. An organisation can use its own terms
// (Organisation terms in the host area); they replace {{occupancy_terms}} below, with
// StudyNest's key details and protections kept around them.

export const OCCUPANCY_V1 = `OCCUPANCY AGREEMENT

This agreement is between the provider (the host) and the resident (the student) named below, made through StudyNest. The resident will live at the provider's boarding house or student residence under an occupancy agreement. The rules that apply to boarders, lodgers and residents in {{state_name}} (for example the NSW occupancy principles under the Boarding Houses Act 2012) apply to it, and nothing in it takes away from them.

StudyNest is not the provider's agent and does not manage the property.

## 1. Key details
Provider: {{host_name}}
Resident: {{student_name}}
Address: {{address}}
Room: {{room_title}}
Term: {{weeks}} weeks, from {{start_date}} to {{end_date}}.

## 2. Fees
The occupancy fee is {{weekly_rent}} a week, paid weekly in advance. The first week is paid when this agreement is signed. The resident will not be asked to pay more than 2 weeks in advance.
{{bills}}
Other charges: {{other_charges}}

## 3. Security deposit
{{bond}}

## 4. Ending the agreement
Either person may end this agreement by giving at least {{notice_weeks}} weeks' notice in writing (a StudyNest message counts), or as the law allows. The provider will not evict the resident except as the law allows, and will give reasons.

## 5. Terms of the provider
{{occupancy_terms}}

## 6. House rules
{{house_rules}}

## 7. Problems and disagreements
Both people will first try to sort out problems by talking. Either person can ask StudyNest for help through the app, and either can contact {{state_help}}.

## 8. Signing
Both people sign this agreement electronically on StudyNest. Each agrees that typing their full name and confirming is their signature, and that this agreement can be kept and shared as an electronic record.
`;

/** StudyNest's draft terms, used when the organisation hasn't added its own. */
export const OCCUPANCY_DEFAULT_TERMS = `The provider will:
- give the resident a room and common areas that are reasonably clean, safe and in reasonable repair, with working smoke alarms;
- tell the resident the house rules in writing before they move in, and give reasonable notice before changing them;
- enter the resident's room only at a reasonable time, with reasonable notice, unless there is an emergency;
- give a receipt for every payment, and return the security deposit, less any amount the resident agrees to or a tribunal orders, within 14 days after the stay ends;
- give at least 4 weeks' written notice before increasing fees.
The resident will:
- pay the fee on time and follow the house rules;
- keep their room reasonably clean and pay for damage they or their visitors cause (not fair wear and tear);
- respect other residents' peace, comfort and privacy, and not do anything illegal at the premises;
- leave the room clean and return keys at the end of the stay.`;
