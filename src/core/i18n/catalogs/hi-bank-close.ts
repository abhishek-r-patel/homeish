// Translate P78 local statement review, allocation and close-release controls.
export const HI_BANK_CLOSE: Readonly<Record<string, string>> = {
  'Import CSV or Selectable-text PDF': 'CSV या चुनने योग्य लिखित PDF आयात करें',
  'Match Statement Evidence': 'बैंक विवरण का प्रमाण मिलाएँ',
  'Bank Review and Month Close': 'बैंक समीक्षा और महीना बंद करें',
  'Review differences and preserve the close basis. Review does not certify the accounts.':
    'अंतरों की समीक्षा करें और बंद करने का आधार सुरक्षित रखें। समीक्षा खातों का प्रमाणन नहीं है।',
  'Review Month': 'समीक्षा महीना',
  'Load Review Checks': 'समीक्षा जाँचें दिखाएँ',
  'Reviewed Society Totals': 'समीक्षित सोसायटी कुल',
  'Reviewed with exceptions or without; this is not certification.':
    'अपवादों के साथ या बिना समीक्षित; यह प्रमाणन नहीं है।',
  'Society Receipts': 'सोसायटी प्राप्तियाँ',
  'Society Spending': 'सोसायटी व्यय',
  'Net Movement': 'शुद्ध बदलाव',
  'This publication shows society-wide totals only. It never includes bank identifiers, names, free text, flat balances or small-group breakdowns.':
    'यह प्रकाशन केवल पूरी सोसायटी के कुल दिखाता है। इसमें बैंक पहचान, नाम, मुक्त पाठ, फ्लैट शेष या छोटे समूह का विवरण नहीं होता।',
  'Review is not a certification. Closing explains frozen differences without creating a new lock or accounting model.':
    'समीक्षा प्रमाणन नहीं है। बंद करने से जमा अंतर समझाए जाते हैं; नया लॉक या लेखा मॉडल नहीं बनता।',
  'Month Closed — Review Recorded Separately': 'महीना बंद — समीक्षा अलग से दर्ज है',
  'Month Close Review': 'महीना बंद करने की समीक्षा',
  '{count} unresolved differences need an explanation. Pending expense approvals still block closure.':
    '{count} अनसुलझे अंतर के लिए स्पष्टीकरण चाहिए। लंबित खर्च मंज़ूरी अभी भी बंद करने से रोकती है।',
  'No unresolved differences are shown for this month.':
    'इस महीने कोई अनसुलझा अंतर नहीं दिख रहा।',
  'Applicable Accounts': 'लागू खाते',
  'Unresolved Differences': 'अनसुलझे अंतर',
  'Unpaid Suppliers': 'अवैतनिक आपूर्तिकर्ता',
  'Cash Count': 'नकद गणना',
  'Accounts and Source Checks': 'खाते और स्रोत जाँचें',
  'Opening Check': 'प्रारंभिक शेष जाँच',
  'Previous close': 'पिछला बंद शेष',
  'Current open': 'वर्तमान प्रारंभिक शेष',
  Advances: 'अग्रिम',
  'Held Deposits': 'रखी गई जमा राशियाँ',
  'Review and Close Month': 'समीक्षा करें और महीना बंद करें',
  'Financial Year Review': 'वित्तीय वर्ष समीक्षा',
  'Review Financial Year': 'वित्तीय वर्ष की समीक्षा करें',
  'Review this April–March year from every closed applicable month? This does not lock the year or certify the accounts.':
    'हर बंद लागू महीने से इस अप्रैल–मार्च वर्ष की समीक्षा करें? इससे वर्ष लॉक या खाते प्रमाणित नहीं होते।',
  'Explanation for Remaining Year Exceptions (if any)':
    'बचे वर्ष अपवादों का स्पष्टीकरण (यदि हो)',
  'This review was invalidated by a later reopening.':
    'बाद में दोबारा खोलने से यह समीक्षा अमान्य हुई।',
  'These are the exact three totals that active residents would see. Names, free text, flat balances and bank identifiers are never included.':
    'सक्रिय निवासी केवल यही तीन कुल देखेंगे। नाम, मुक्त पाठ, फ्लैट शेष या बैंक पहचान कभी शामिल नहीं होते।',
  'Publish These Resident Totals': 'निवासियों के लिए ये कुल प्रकाशित करें',
  'Publish only these three society totals to active residents under Budget sharing?':
    'बजट साझा करने के नियम से सक्रिय निवासियों को केवल ये तीन सोसायटी कुल प्रकाशित करें?',
  'The resident totals could not be previewed.':
    'निवासी कुल का पूर्वावलोकन नहीं हो सका।',
  'No current financial year review.': 'वर्तमान वित्तीय वर्ष समीक्षा नहीं है।',
  'Review and Publication History': 'समीक्षा और प्रकाशन इतिहास',
  'No close reviews yet.': 'अभी बंद करने की समीक्षा नहीं है।',
  'Reviewed by': 'समीक्षक',
  'Private Review PDF': 'निजी समीक्षा PDF',
  'Review CSV Schedule': 'समीक्षा CSV सूची',
  'Withdraw Resident Totals': 'निवासी कुल वापस लें',
  'Reason for Withdrawal': 'वापस लेने का कारण',
  'Explanation for Unresolved Differences (if any)':
    'अनसुलझे अंतर का स्पष्टीकरण (यदि हो)',
  'Choose a file that is 10 MiB or smaller.': '10 MiB या उससे छोटी फ़ाइल चुनें।',
  'Choose a PDF that is 10 MiB or smaller.': '10 MiB या उससे छोटी PDF चुनें।',
  'Choose a PDF with no more than 100 pages.': '100 पृष्ठों से अधिक की PDF न चुनें।',
  'No selectable transaction lines were found. Use CSV or enter the rows manually.':
    'कोई चुनने योग्य लेन-देन पंक्ति नहीं मिली। CSV लें या पंक्तियाँ स्वयं दर्ज करें।',
  'This statement is password-protected. Enter its password locally.':
    'यह विवरण पासवर्ड से सुरक्षित है। उसका पासवर्ड स्थानीय रूप से डालें।',
  'That password did not open the statement. Try again or cancel.':
    'उस पासवर्ड से विवरण नहीं खुला। फिर कोशिश करें या रद्द करें।',
  'The selectable text in this PDF could not be read. Use CSV or enter the rows manually.':
    'इस PDF का चुनने योग्य पाठ पढ़ा नहीं जा सका। CSV लें या पंक्तियाँ स्वयं दर्ज करें।',
  'The statement could not be read.': 'बैंक विवरण पढ़ा नहीं जा सका।',
  'Read this file only in this browser. Homeish never uploads the statement or stores its password, file name or full narration.':
    'यह फ़ाइल केवल इसी ब्राउज़र में पढ़ी जाती है। Homeish विवरण अपलोड नहीं करता और न पासवर्ड, फ़ाइल नाम या पूरा विवरण रखता है।',
  'Save Mapping for This Account': 'इस खाते के लिए मिलान मानचित्र सहेजें',
  'Saved Mapping': 'सहेजा मानचित्र',
  'New mapping': 'नया मानचित्र',
  'Version {version}': 'संस्करण {version}',
  'Mapping Name': 'मानचित्र नाम',
  'File Format': 'फ़ाइल प्रारूप',
  'Selectable-text PDF': 'चुनने योग्य पाठ वाली PDF',
  'Date Format': 'तारीख प्रारूप',
  'Day / Month / Year': 'दिन / माह / वर्ष',
  'Year / Month / Day': 'वर्ष / माह / दिन',
  'Month / Day / Year': 'माह / दिन / वर्ष',
  'Date Column': 'तारीख स्तंभ',
  'Amount Columns': 'राशि स्तंभ',
  'Debit and Credit': 'निकासी और जमा',
  'One Signed Amount': 'एक चिह्नित राशि',
  'Signed Amount Column': 'चिह्नित राशि स्तंभ',
  'Debit Column': 'निकासी स्तंभ',
  'Credit Column': 'जमा स्तंभ',
  'Reference Column': 'संदर्भ स्तंभ',
  'Party or Narration Column': 'पक्ष या विवरण स्तंभ',
  'Running Balance Column': 'चलता शेष स्तंभ',
  'The first row contains column names': 'पहली पंक्ति में स्तंभ नाम हैं',
  'Statement File': 'बैंक विवरण फ़ाइल',
  'Maximum 10 MiB, 2,000 transaction rows and, for PDFs, 100 pages. Files are not uploaded or stored.':
    'अधिकतम 10 MiB, 2,000 लेन-देन पंक्तियाँ और PDF के लिए 100 पृष्ठ। फ़ाइलें अपलोड या संग्रहीत नहीं होतीं।',
  'PDF Password (Local Only)': 'PDF पासवर्ड (केवल स्थानीय)',
  'Try Password': 'पासवर्ड आज़माएँ',
  'Reading selectable text locally…': 'चुनने योग्य पाठ स्थानीय रूप से पढ़ रहे हैं…',
  'Cancel and Clear File': 'रद्द करें और फ़ाइल साफ़ करें',
  'Add Selected Rows to Statement': 'चुनी पंक्तियाँ विवरण में जोड़ें',
  'Add exactly these reviewed rows? This does not post money, pay anyone or call the bank.':
    'समीक्षित पंक्तियाँ ही जोड़ें? इससे धन दर्ज, किसी को भुगतान या बैंक से संपर्क नहीं होगा।',
  'PDF controls · {pages} pages': 'PDF नियंत्रण · {pages} पृष्ठ',
  'Printed Opening Balance': 'मुद्रित प्रारंभिक शेष',
  'Printed Credits': 'मुद्रित जमा',
  'Printed Debits': 'मुद्रित निकासी',
  'Printed Closing Balance': 'मुद्रित अंतिम शेष',
  'Confirmation is blocked unless opening + credits − debits equals closing.':
    'प्रारंभिक + जमा − निकासी अंतिम शेष के बराबर होने तक पुष्टि बंद रहती है।',
  '{selected} selected in, {excluded} excluded. Selected money: {incoming} in and {outgoing} out.':
    '{selected} चयनित, {excluded} छोड़ी गईं। चुना धन: {incoming} जमा और {outgoing} निकासी।',
  Include: 'शामिल करें',
  'Source Line': 'स्रोत पंक्ति',
  'Proposed Values': 'प्रस्तावित मान',
  'Why kept twice, if needed': 'ज़रूरत पर दो बार रखने का कारण',
  'Include source row {row}': 'स्रोत पंक्ति {row} शामिल करें',
  'Page {page}, line {row}': 'पृष्ठ {page}, पंक्ति {row}',
  'Invalid date': 'अमान्य तारीख',
  'Invalid amount': 'अमान्य राशि',
  'Reason to keep source row {row} if similar':
    'समान होने पर स्रोत पंक्ति {row} रखने का कारण',
  Statement: 'बैंक विवरण',
  remaining: 'शेष',
  'Choose statement item': 'बैंक विवरण पंक्ति चुनें',
  'Choose book entry': 'बही प्रविष्टि चुनें',
  'Evidence Only': 'केवल प्रमाण',
  'Matching explains money already on the statement and in the books. It never assigns a household, posts a payment or moves money.':
    'मिलान विवरण और बही में पहले से मौजूद धन समझाता है। यह किसी घर को नहीं जोड़ता, भुगतान दर्ज नहीं करता या धन नहीं हिलाता।',
  'Every statement item is matched or cancelled.':
    'हर बैंक विवरण पंक्ति मिली या रद्द की जा चुकी है।',
  Remaining: 'शेष',
  'Suggested exact candidate: {voucher}': 'सुझाया सटीक विकल्प: {voucher}',
  '{count} competing exact candidates. Choose explicitly.':
    '{count} प्रतिस्पर्धी सटीक विकल्प हैं। स्पष्ट रूप से चुनें।',
  'No exact amount suggestion. A deliberate partial or grouped match may explain the difference.':
    'सटीक राशि का सुझाव नहीं। सोच-समझकर आंशिक या समूह मिलान से अंतर समझाया जा सकता है।',
  'Open Income Form with These Details': 'इन विवरणों के साथ आय फ़ॉर्म खोलें',
  'Open Expense Form with These Details': 'इन विवरणों के साथ खर्च फ़ॉर्म खोलें',
  'Confirm Selected Evidence Links': 'चुने प्रमाण लिंक की पुष्टि करें',
  'Confirm these allocations? Recheck the remainders because another administrator may have matched them.':
    'इन आवंटनों की पुष्टि करें? शेष फिर जाँचें क्योंकि दूसरे प्रशासक ने इन्हें मिलाया हो सकता है।',
  'A single confirmation may include partial, grouped or many-to-many links. Amounts cannot exceed either live remainder.':
    'एक पुष्टि में आंशिक, समूह या अनेक-से-अनेक लिंक हो सकते हैं। राशि किसी शेष से अधिक नहीं हो सकती।',
  'Statement Item': 'बैंक विवरण पंक्ति',
  'Book Entry': 'बही प्रविष्टि',
  'Reversal needs review': 'उलट प्रविष्टि की समीक्षा चाहिए',
  'Allocated Amount': 'आवंटित राशि',
  'Add Allocation': 'आवंटन जोड़ें',
  'Record Missing Expense or Income': 'छूटा खर्च या आय दर्ज करें',
  'Post it through the normal review first, then return here to match the posted entry.':
    'पहले सामान्य समीक्षा से दर्ज करें, फिर दर्ज प्रविष्टि मिलाने के लिए यहाँ लौटें।',
  'Match History': 'मिलान इतिहास',
  'No evidence links yet.': 'अभी प्रमाण लिंक नहीं हैं।',
  'Later evidence': 'बाद का प्रमाण',
  Undone: 'वापस लिया',
  'Undo reason: {reason}': 'वापस लेने का कारण: {reason}',
  'Undo Match': 'मिलान वापस लें',
  'Undo this evidence link? The financial records and statement item remain unchanged.':
    'यह प्रमाण लिंक वापस लें? वित्तीय रिकॉर्ड और बैंक विवरण पंक्ति नहीं बदलेंगे।',
  'Reason for Undoing': 'वापस लेने का कारण',
};
