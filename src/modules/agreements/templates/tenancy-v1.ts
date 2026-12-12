// Residential tenancy agreement, version 1 (D-075). DRAFT WORDING: written by StudyNest
// for testing the offer-and-sign flow for granny flats and self-contained places. NOT
// reviewed by a lawyer. Every state prescribes its own standard tenancy agreement or
// required terms; this draft names that form and says its terms apply, but a lawyer
// must confirm whether the full prescribed form has to be reproduced here before staff
// mark this version "lawyer approved" in Admin > Agreements.
//
// Placeholders are {{name}}; every one must be filled (render() throws otherwise).

export const TENANCY_V1 = `RESIDENTIAL TENANCY AGREEMENT

This agreement is between the landlord (the host) and the tenant (the student) named below, made through StudyNest. It is a residential tenancy agreement for {{state_name}}. The terms in {{state_form}} are part of this agreement and apply to it. If anything in this agreement is different from those terms or from the law, those terms and the law win. Neither person can contract out of the law.

StudyNest is not the landlord's agent and does not manage the property. StudyNest provides the platform the tenant and landlord use to agree, sign and pay.

## 1. Key details
Landlord: {{host_name}}
Tenant: {{student_name}}
Premises: {{address}}
Description: {{room_title}}
Term: a fixed term of {{weeks}} weeks, from {{start_date}} to {{end_date}}.

## 2. Rent
Rent is {{weekly_rent}} a week, paid weekly in advance. The first week is paid when this agreement is signed. The tenant will not be asked to pay more than 2 weeks' rent in advance.
{{bills}}
The tenant can pay by card through StudyNest, straight to the landlord, at no cost to the tenant. The tenant can also ask for a fee-free way to pay, such as bank transfer or Centrepay, and the landlord will provide one where the law requires it.
Other charges: {{other_charges}}
No fee is charged to the tenant for preparing or signing this agreement.

## 3. Bond
{{bond}}

## 4. Before the tenancy starts
The landlord has given, or will give before the tenant signs, the information statement or guide this state requires for new tenants, and a condition report for the premises. The tenant can note anything they disagree with on the condition report and return it within the time the state allows.

## 5. The premises
The landlord will give the tenant vacant possession on the start date, keep the premises reasonably clean, fit to live in and in reasonable repair, and meet the state's minimum standards (including working smoke alarms).
The tenant will keep the premises reasonably clean, pay for damage they or their visitors cause (not fair wear and tear), and tell the landlord about damage or anything needing repair as soon as they can. Urgent repairs can be reported at any time through StudyNest and directly to the landlord.

## 6. Use and house rules
The tenant will use the premises mainly as a home and not for anything illegal, and will not interfere with the neighbours' peace, comfort or privacy. These rules, shown on the listing, also apply where the law allows:
{{house_rules}}

## 7. Entry and privacy
The landlord may only enter the premises in the cases and with the notice the state's law allows, except in an emergency.

## 8. Ending the tenancy
The tenancy ends as the state's law allows. The tenant's notice to end it early, and the landlord's, must follow that law. The parties agree that {{notice_weeks}} weeks' written notice (a StudyNest message counts, where the law allows) is the least either will give where the law lets them choose. Break fees or compensation for ending a fixed term early are only those the law allows.
At the end, the tenant will leave the premises reasonably clean, in the same condition as the condition report (apart from fair wear and tear), and return all keys.

## 9. Problems and disagreements
Both people will first try to sort out problems by talking. Either person can ask StudyNest for help through the app, and either can contact {{state_help}} or apply to the state's tribunal.

## 10. Signing
Both people sign this agreement electronically on StudyNest. Each agrees that typing their full name and confirming is their signature, and that this agreement can be kept and shared as an electronic record. Each keeps a copy, which they can download from StudyNest at any time.
`;
