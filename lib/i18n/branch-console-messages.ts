/**
 * Labels for the branch management console (/[locale]/branches). Kept in a
 * module (like product-manager-messages.ts) so this work doesn't reshuffle
 * messages/*.json. Arabic and Somali wording should get a native-speaker
 * review before release.
 */
const MESSAGES = {
  title: { en: "Branch management", ar: "إدارة الفروع", so: "Maamulka laamaha" },
  subtitle: { en: "Orders, availability, stock and staff for the branches you manage.", ar: "الطلبات والتوفر والمخزون والموظفون للفروع التي تديرها.", so: "Dalabaadka, helitaanka, kaydka iyo shaqaalaha laamaha aad maamusho." },
  roleplatform_owner: { en: "Platform owner", ar: "مالك المنصة", so: "Milkiilaha madasha" },
  rolesupervisor: { en: "Central supervisor", ar: "المشرف المركزي", so: "Kormeeraha guud" },
  rolebranch_manager: { en: "Branch manager", ar: "مدير الفرع", so: "Maareeyaha laanta" },
  rolebranch_staff: { en: "Branch staff", ar: "موظف الفرع", so: "Shaqaalaha laanta" },
  rolebusiness_owner: { en: "Business owner (view only)", ar: "مالك النشاط (عرض فقط)", so: "Milkiilaha ganacsiga (eegid keliya)" },
  readOnlyNote: {
    en: "View only: orders and reports of both branches. Order changes are made by the branch teams and the central supervisor.",
    ar: "عرض فقط: طلبات وتقارير الفرعين. يُجري فريقا الفرعين والمشرف المركزي أي تغيير على الطلبات.",
    so: "Eegid keliya: dalabaadka iyo warbixinnada labada laan. Isbeddelada dalabaadka waxaa sameeya kooxaha laamaha iyo kormeeraha guud.",
  },
  unassignedTitle: { en: "Unassigned earlier orders", ar: "طلبات سابقة غير مُسندة", so: "Dalabaad hore oo aan laan loo qoondayn" },
  unassignedHint: {
    en: "Orders placed before branches existed whose store can't be determined reliably. Only you and the platform owner see them. Assign each one only when you are sure; every assignment is recorded.",
    ar: "طلبات سابقة لإنشاء الفروع لا يمكن تحديد متجرها بثقة. لا يراها سواك ومالك المنصة. أسند كل طلب فقط عند التأكد؛ يُسجَّل كل إسناد.",
    so: "Dalabaad la sameeyay ka hor intaan laamuhu jirin oo dukaankooda si hubaal ah loo garan karin. Adiga iyo milkiilaha madasha oo keliya ayaa arka. Laan u qoondee marka aad hubto oo keliya; qoondayn kasta waa la diiwaangeliyaa.",
  },
  recordedCity: { en: "City recorded on the order", ar: "المدينة المسجلة في الطلب", so: "Magaalada lagu qoray dalabka" },
  noCity: { en: "none", ar: "لا يوجد", so: "ma jirto" },
  assignTo: { en: "Assign to", ar: "إسناد إلى", so: "U qoondee" },
  reason: { en: "Reason (required)", ar: "السبب (مطلوب)", so: "Sababta (waa qasab)" },
  assign: { en: "Assign", ar: "إسناد", so: "Qoondee" },
  noUnassigned: { en: "No unassigned orders.", ar: "لا توجد طلبات غير مُسندة.", so: "Ma jiraan dalabaad aan la qoondayn." },
  // Unassigned orders: load failure, counts, assignment results (2026-12-21)
  unassignedLoadFailed: {
    en: "The unassigned orders could not be loaded right now. Refresh the page to try again.",
    ar: "تعذّر تحميل الطلبات غير المُسندة الآن. حدّث الصفحة للمحاولة مرة أخرى.",
    so: "Dalabaadka aan la qoondayn hadda lama soo rari karin. Dib u cusbooneysii bogga si aad mar kale isugu daydo.",
  },
  unassignedCount: { en: "Waiting for a branch: {count}", ar: "بانتظار الإسناد إلى فرع: {count}", so: "Sugaya in laan loo qoondeeyo: {count}" },
  assignSaved: { en: "Order assigned to the branch.", ar: "تم إسناد الطلب إلى الفرع.", so: "Dalabka waa loo qoondeeyay laanta." },
  assignErrNotFound: {
    en: "This order is no longer available to you. Refresh the page.",
    ar: "لم يعد هذا الطلب متاحًا لك. حدّث الصفحة.",
    so: "Dalabkan hadda kuuma diyaarsana. Dib u cusbooneysii bogga.",
  },
  assignErrNotAuthorized: {
    en: "Only the platform owner or this business's central supervisor can assign orders.",
    ar: "لا يمكن إسناد الطلبات إلا لمالك المنصة أو المشرف المركزي لهذا النشاط.",
    so: "Kaliya milkiilaha madasha ama kormeeraha guud ee ganacsigan ayaa qoondeyn kara dalabaadka.",
  },
  assignErrAlreadyAssigned: {
    en: "This order already belongs to a branch. Refresh the page.",
    ar: "هذا الطلب مُسند إلى فرع بالفعل. حدّث الصفحة.",
    so: "Dalabkan horey ayaa loo qoondeeyay laan. Dib u cusbooneysii bogga.",
  },
  assignErrWrongBranch: {
    en: "That branch belongs to another business. Choose one of this business's branches.",
    ar: "هذا الفرع يتبع نشاطًا آخر. اختر أحد فروع هذا النشاط.",
    so: "Laantaasi waxay ka tirsan tahay ganacsi kale. Dooro mid ka mid ah laamaha ganacsigan.",
  },
  assignErrReasonRequired: { en: "Enter the reason for this assignment.", ar: "أدخل سبب هذا الإسناد.", so: "Qor sababta qoondeyntan." },
  assignErrUnavailable: {
    en: "The order was not assigned because the server could not be reached. You can try again.",
    ar: "لم يُسنَد الطلب لأنه تعذّر الوصول إلى الخادم. يمكنك المحاولة مرة أخرى.",
    so: "Dalabka looma qoondeyn sababtoo ah server-ka lama gaari karin. Mar kale ayaad isku dayi kartaa.",
  },
  assignChecking: {
    en: "We couldn't confirm the assignment yet — checking the order's current state…",
    ar: "لم نتمكن من تأكيد الإسناد بعد — جارٍ التحقق من حالة الطلب الحالية…",
    so: "Weli lama xaqiijin qoondeynta — waxaa la hubinayaa xaaladda dalabka hadda…",
  },
  assignBlocked: {
    en: "We still can't confirm whether this order was assigned. Use “Check again” before trying another assignment.",
    ar: "ما زال تعذّر تأكيد ما إذا كان هذا الطلب قد أُسند. استخدم «تحقّق مجددًا» قبل أي محاولة إسناد أخرى.",
    so: "Weli lama xaqiijin karo in dalabkan la qoondeeyay. Isticmaal “Hubi mar kale” ka hor intaadan isku dayin qoondeyn kale.",
  },
  checkAgain: { en: "Check again", ar: "تحقّق مجددًا", so: "Hubi mar kale" },
  assignSavedDetail: {
    en: "Order {reference} was assigned to {branch}.",
    ar: "تم إسناد الطلب {reference} إلى فرع {branch}.",
    so: "Dalabka {reference} waxaa loo qoondeeyay laanta {branch}.",
  },
  unassignedShowingNewest: {
    en: "Showing the newest {shown} of {total}.",
    ar: "يُعرض أحدث {shown} من أصل {total}.",
    so: "Waxaa la muujinayaa {shown} kii ugu dambeeyay ee {total}.",
  },
  assignErrFailed: { en: "The order could not be assigned. Please try again.", ar: "تعذّر إسناد الطلب. حاول مرة أخرى.", so: "Dalabka lama qoondeyn karin. Fadlan mar kale isku day." },
  allBranches: { en: "All branches", ar: "جميع الفروع", so: "Dhammaan laamaha" },
  openBranch: { en: "Open dashboard", ar: "فتح لوحة الفرع", so: "Fur dashboard-ka" },
  tabOrders: { en: "Orders", ar: "الطلبات", so: "Dalabaadka" },
  tabInventory: { en: "Products & stock", ar: "المنتجات والمخزون", so: "Alaabta & kaydka" },
  tabStaff: { en: "Staff", ar: "الموظفون", so: "Shaqaalaha" },
  tabReports: { en: "Reports", ar: "التقارير", so: "Warbixinnada" },
  tabSettings: { en: "Branch settings", ar: "إعدادات الفرع", so: "Dejinta laanta" },
  ordersTotal: { en: "Orders", ar: "الطلبات", so: "Dalabaadka" },
  ordersOpen: { en: "Open", ar: "قيد التنفيذ", so: "Furan" },
  ordersCompleted: { en: "Completed", ar: "مكتملة", so: "La dhammeeyay" },
  ordersCancelled: { en: "Cancelled / returned", ar: "ملغاة / مرتجعة", so: "La joojiyay / la celiyay" },
  revenueCompleted: { en: "Completed sales", ar: "المبيعات المكتملة", so: "Iibka la dhammeeyay" },
  last30: { en: "Last 30 days", ar: "آخر 30 يوماً", so: "30-kii maalmood ee u dambeeyay" },
  statusactive: { en: "Active", ar: "نشط", so: "Shaqaynaya" },
  statuscoming_soon: { en: "Coming soon", ar: "قريباً", so: "Dhawaan" },
  statusinactive: { en: "Inactive", ar: "غير نشط", so: "Ma shaqaynayo" },
  pickup: { en: "Pickup", ar: "استلام", so: "Ka qaado" },
  delivery: { en: "Delivery", ar: "توصيل", so: "Gaarsiin" },
  noOrders: { en: "No orders for this branch yet.", ar: "لا توجد طلبات لهذا الفرع بعد.", so: "Weli dalab looma helin laantan." },
  inventoryHint: {
    en: "Availability and stock here apply to this branch only. Prices are shared by all branches.",
    ar: "التوفر والمخزون هنا خاصان بهذا الفرع فقط. الأسعار موحّدة لجميع الفروع.",
    so: "Helitaanka iyo kaydka halkan waxay khuseeyaan laantan oo keliya. Qiimayaashu waa isku mid laamaha oo dhan.",
  },
  sharedPrice: { en: "Shared price", ar: "السعر الموحّد", so: "Qiimaha guud" },
  priceCentralNote: {
    en: "Set by the central supervisor or the platform owner; applies to every branch.",
    ar: "يحدده المشرف المركزي أو مالك المنصة، ويسري على جميع الفروع.",
    so: "Waxaa dejiya kormeeraha guud ama milkiilaha madasha; wuxuu khuseeyaa laamaha oo dhan.",
  },
  priceNotSet: { en: "Not set", ar: "غير محدد", so: "Lama dejin" },
  availableHere: { en: "Available here", ar: "متوفر هنا", so: "Halkan waa la heli karaa" },
  visibleHere: { en: "Shown here", ar: "ظاهر هنا", so: "Halkan waa muuqdaa" },
  stock: { en: "Stock", ar: "المخزون", so: "Kayd" },
  shades: { en: "{count} shades", ar: "{count} درجات", so: "{count} midab" },
  offInCatalogue: { en: "Off in the shared catalogue", ar: "متوقف في الكتالوج الموحّد", so: "Waa ka xidhan yahay kaydka guud" },
  save: { en: "Save", ar: "حفظ", so: "Kaydi" },
  saved: { en: "Saved", ar: "تم الحفظ", so: "Waa la kaydiyay" },
  search: { en: "Search products", ar: "ابحث عن المنتجات", so: "Raadi alaabta" },
  showing: { en: "Showing {shown} of {total}", ar: "عرض {shown} من {total}", so: "Waxaa la muujinayaa {shown} ee {total}" },
  showMore: { en: "Show more", ar: "عرض المزيد", so: "Muuji wax dheeraad ah" },
  filterAll: { en: "All", ar: "الكل", so: "Dhammaan" },
  filterAvailable: { en: "Available here", ar: "متوفر هنا", so: "Halkan waa la heli karaa" },
  filterUnavailable: { en: "Not available here", ar: "غير متوفر هنا", so: "Halkan lagama heli karo" },
  staffAdd: { en: "Add a team member", ar: "إضافة عضو للفريق", so: "Ku dar xubin" },
  staffSearch: { en: "Search by name or phone", ar: "ابحث بالاسم أو الهاتف", so: "Ku raadi magac ama telefoon" },
  staffAddAs: { en: "Add as", ar: "إضافة بصفة", so: "Ku dar sida" },
  staffActive: { en: "Active", ar: "نشط", so: "Firfircoon" },
  staffDisabled: { en: "Disabled", ar: "معطّل", so: "La joojiyay" },
  disable: { en: "Disable", ar: "تعطيل", so: "Jooji" },
  enable: { en: "Enable", ar: "تفعيل", so: "Hawl geli" },
  noStaff: { en: "No team members assigned yet.", ar: "لم يُعيَّن أي عضو بعد.", so: "Weli xubin looma magacaabin." },
  staffManagersNote: {
    en: "Branch managers are appointed by the central supervisor or the platform owner.",
    ar: "يعيّن المشرف المركزي أو مالك المنصة مديري الفروع.",
    so: "Maareeyayaasha laamaha waxaa magacaaba kormeeraha guud ama milkiilaha madasha.",
  },
  settingsHint: {
    en: "A branch can take orders only when it is active and offers pickup or delivery. Address, phone and delivery details are not set here.",
    ar: "لا يستقبل الفرع الطلبات إلا إذا كان نشطاً ويوفر الاستلام أو التوصيل. لا تُحدَّد هنا العناوين أو الهواتف أو تفاصيل التوصيل.",
    so: "Laantu dalab ma qaadan karto ilaa ay shaqaynayso oo ay bixiso qaadasho ama gaarsiin. Cinwaanka, telefoonka iyo faahfaahinta gaarsiinta halkan lagama dejiyo.",
  },
  openPlatformOwnerOnly: {
    en: "This branch is not open yet. Only the platform owner can open it for orders or set up pickup and delivery.",
    ar: "هذا الفرع غير مفتوح بعد. وحده مالك المنصة يمكنه فتحه لاستقبال الطلبات أو تفعيل الاستلام والتوصيل.",
    so: "Laantani weli lama furin. Kaliya milkiilaha madasha ayaa u furi kara dalabyada ama dejin kara qaadashada iyo gaarsiinta.",
  },
  status: { en: "Status", ar: "الحالة", so: "Xaaladda" },
  previewBanner: {
    en: "Local preview — catalogue sample only (no orders or staff), changes are disabled.",
    ar: "معاينة محلية — عينة من الكتالوج فقط (بدون طلبات أو موظفين)، والتعديلات معطّلة.",
    so: "Muuqaal maxalli ah — tusaale kaydka oo keliya (dalab iyo shaqaale ma jiraan), isbeddelada waa xidhan yihiin.",
  },
  yourRole: { en: "Your role", ar: "دورك", so: "Doorkaaga" },

  // Central supervisor dashboard (2026-12-04)
  centralTitle: { en: "Central supervisor", ar: "المشرف المركزي", so: "Kormeeraha guud" },
  centralEntry: { en: "Central supervisor dashboard", ar: "لوحة المشرف المركزي", so: "Dashboard-ka kormeeraha guud" },
  navOverview: { en: "Overview", ar: "نظرة عامة", so: "Guudmar" },
  navCatalogue: { en: "Catalogue & prices", ar: "الكتالوج والأسعار", so: "Kaydka & qiimayaasha" },
  navOrders: { en: "All orders", ar: "جميع الطلبات", so: "Dalabaadka oo dhan" },
  navLoyalty: { en: "Loyalty", ar: "برنامج الولاء", so: "Abaalmarinta" },
  navStaff: { en: "All staff", ar: "جميع الموظفين", so: "Shaqaalaha oo dhan" },
  // Tab label only (the page heading keeps the full unassignedTitle): the full Somali title made the
  // tab bar wider than its container, which clipped the count badge at the end of this tab.
  navUnassigned: { en: "Unassigned earlier orders", ar: "طلبات سابقة غير مُسندة", so: "Aan la qoondayn" },
  period: { en: "Period", ar: "الفترة", so: "Muddada" },
  range7: { en: "7 days", ar: "7 أيام", so: "7 maalmood" },
  range30: { en: "30 days", ar: "30 يوماً", so: "30 maalmood" },
  range90: { en: "90 days", ar: "90 يوماً", so: "90 maalmood" },
  rangeall: { en: "All time", ar: "كل الفترات", so: "Waqtiga oo dhan" },
  comparisonTitle: { en: "Branch comparison", ar: "مقارنة الفروع", so: "Isbarbardhigga laamaha" },
  metric: { en: "Measure", ar: "المقياس", so: "Cabbirka" },
  completedSales: { en: "Completed sales (before returns)", ar: "المبيعات المكتملة (قبل المرتجعات)", so: "Iibka la dhammeeyay (ka hor celinta)" },
  returnsCount: { en: "Returns", ar: "المرتجعات", so: "Celinta" },
  returnsAmount: { en: "Returned amount", ar: "قيمة المرتجعات", so: "Lacagta la celiyay" },
  netSales: { en: "Net sales (after returns)", ar: "صافي المبيعات (بعد المرتجعات)", so: "Iibka saafiga ah (kadib celinta)" },
  averageOrder: { en: "Average completed order", ar: "متوسط الطلب المكتمل", so: "Celceliska dalabka la dhammeeyay" },
  topProducts: { en: "Best sellers (completed orders)", ar: "الأكثر مبيعاً (طلبات مكتملة)", so: "Kuwa ugu iibka badan (dalabaad la dhammeeyay)" },
  none: { en: "None yet", ar: "لا يوجد بعد", so: "Weli ma jiro" },
  filterBranch: { en: "Branch", ar: "الفرع", so: "Laanta" },
  filterStatus: { en: "Status", ar: "الحالة", so: "Xaaladda" },
  filterFrom: { en: "From", ar: "من", so: "Laga bilaabo" },
  filterTo: { en: "To", ar: "إلى", so: "Ilaa" },
  filterSearch: { en: "Reference, name or phone", ar: "المرجع أو الاسم أو الهاتف", so: "Tixraac, magac ama telefoon" },
  apply: { en: "Apply", ar: "تطبيق", so: "Codso" },
  reset: { en: "Reset", ar: "إعادة ضبط", so: "Dib u celi" },
  allStatuses: { en: "All statuses", ar: "جميع الحالات", so: "Xaaladaha oo dhan" },
  noOrdersFilter: { en: "No orders match these filters.", ar: "لا توجد طلبات مطابقة لهذه المرشحات.", so: "Ma jiraan dalabaad ku habboon shaandhooyinkan." },
  ordersRulesNote: {
    en: "Completed orders stay completed. Goods brought back later are recorded as returns, not cancellations.",
    ar: "تبقى الطلبات المكتملة مكتملة. تُسجَّل البضائع المُعادة لاحقاً كمرتجعات وليس كإلغاء.",
    so: "Dalabaadka la dhammeeyay sidaas ayay ku sii jiraan. Alaabta dib loo soo celiyo waxaa loo diiwaangeliyaa celin, ma aha joojin.",
  },
  catalogueHint: {
    en: "One shared catalogue and one price list for both branches. Changes apply everywhere immediately. Products can be hidden or switched off; permanent deletion is reserved for the platform owner.",
    ar: "كتالوج واحد وقائمة أسعار واحدة للفرعين. تسري التغييرات فوراً في كل مكان. يمكن إخفاء المنتجات أو إيقافها؛ الحذف النهائي لمالك المنصة فقط.",
    so: "Hal kayd iyo hal liis qiimo oo labada laan wadaagaan. Isbeddeladu isla markiiba meel kasta ayay ka dhaqan galaan. Alaabta waa la qarin karaa ama la dami karaa; tirtirka joogtada ah waxaa leh milkiilaha madasha oo keliya.",
  },
  addonsTitle: { en: "Options & add-ons", ar: "الخيارات والإضافات", so: "Doorashooyinka & waxyaabaha lagu daro" },
  shadesTitle: { en: "Shades", ar: "الدرجات", so: "Midabada" },
  shadesHint: {
    en: "Add a shade or change its name, colour, shared price or catalogue availability. Branch availability and stock are set per branch.",
    ar: "أضف درجة أو غيّر اسمها أو لونها أو سعرها الموحّد أو توفرها في الكتالوج. يُحدَّد التوفر والمخزون لكل فرع على حدة.",
    so: "Ku dar midab ama beddel magaciisa, midabkiisa, qiimaha guud ama helitaankiisa kaydka. Helitaanka iyo kaydka laan kasta gooni ayaa loo dejiyaa.",
  },
  chooseProduct: { en: "Choose a product", ar: "اختر منتجاً", so: "Dooro alaab" },
  addShade: { en: "Add shade", ar: "إضافة درجة", so: "Ku dar midab" },
  shadeName: { en: "Shade name", ar: "اسم الدرجة", so: "Magaca midabka" },
  hexColor: { en: "Colour (#RRGGBB)", ar: "اللون (#RRGGBB)", so: "Midabka (#RRGGBB)" },
  priceInherit: { en: "Empty = product price", ar: "فارغ = سعر المنتج", so: "Madhan = qiimaha alaabta" },
  availableInCatalogue: { en: "Available", ar: "متوفر", so: "Waa la heli karaa" },
  noShades: { en: "This product has no shades.", ar: "لا توجد درجات لهذا المنتج.", so: "Alaabtan midab ma leh." },
  loyaltyHint: {
    en: "One rewards program and one balance per customer across both branches. Points rules are unchanged here.",
    ar: "برنامج مكافآت واحد ورصيد واحد لكل عميل في الفرعين. لا تتغير قواعد النقاط هنا.",
    so: "Hal barnaamij abaalmarin iyo hal haraaga macmiil kasta labada laan. Xeerarka dhibcaha halkan isma beddelaan.",
  },
  noProgram: { en: "No rewards program is set up for this business.", ar: "لا يوجد برنامج مكافآت لهذا النشاط.", so: "Ganacsigan barnaamij abaalmarin looma samayn." },
  members: { en: "Members", ar: "الأعضاء", so: "Xubnaha" },
  activeMembers: { en: "Active members", ar: "الأعضاء النشطون", so: "Xubnaha firfircoon" },
  pointsIssued: { en: "Points issued", ar: "النقاط الممنوحة", so: "Dhibcaha la bixiyay" },
  pointsRedeemed: { en: "Points redeemed", ar: "النقاط المستبدلة", so: "Dhibcaha la isticmaalay" },
  pointsOutstanding: { en: "Points outstanding", ar: "النقاط القائمة", so: "Dhibcaha haray" },
  purchasesRecorded: { en: "Purchases recorded", ar: "المشتريات المسجلة", so: "Iibsiyada la diiwaangeliyay" },
  rewardsRedeemed: { en: "Rewards redeemed", ar: "المكافآت المستبدلة", so: "Abaalmarinaha la isticmaalay" },
  byBranch: { en: "Counter activity by branch", ar: "نشاط نقطة البيع حسب الفرع", so: "Hawsha miiska laan kasta" },
  noBranchRecorded: { en: "Online / no branch", ar: "عبر الإنترنت / بدون فرع", so: "Online / laan la'aan" },
  topMembers: { en: "Top members", ar: "أبرز الأعضاء", so: "Xubnaha ugu sarreeya" },
  counterStaff: { en: "Counter staff", ar: "موظفو نقطة البيع", so: "Shaqaalaha miiska" },
  counterStaffHint: {
    en: "Counter staff record purchases and redemptions at the shop. Their branch decides where each counter transaction is recorded. Staff without a branch should be assigned.",
    ar: "يسجّل موظفو نقطة البيع المشتريات والاستبدالات في المتجر. يحدد فرعهم مكان تسجيل كل عملية. يجب إسناد الموظفين الذين ليس لهم فرع.",
    so: "Shaqaalaha miisku waxay diiwaangeliyaan iibsiyada iyo isticmaalka dukaanka. Laantoodu waxay go'aamisaa halka hawl kasta lagu diiwaangeliyo. Shaqaalaha aan laan lahayn waa in laan loo qoondeeyaa.",
  },
  noBranchYet: { en: "No branch yet", ar: "بلا فرع بعد", so: "Weli laan ma leh" },
  counterRolestaff: { en: "Counter staff", ar: "موظف نقطة البيع", so: "Shaqaale miis" },
  counterRolemanager: { en: "Counter manager", ar: "مدير نقطة البيع", so: "Maareeye miis" },
  addCounterStaff: { en: "Add counter staff", ar: "إضافة موظف لنقطة البيع", so: "Ku dar shaqaale miis" },
  noCounterStaff: { en: "No counter staff yet.", ar: "لا يوجد موظفو نقطة بيع بعد.", so: "Weli shaqaale miis ma jiro." },

  // Returns (2026-12-05)
  navReturns: { en: "Returns", ar: "المرتجعات", so: "Celinta" },
  returnsSubtitle: {
    en: "Record goods brought back after a completed order. The order stays completed; each return is a permanent record that cannot be changed or deleted.",
    ar: "سجّل البضائع المُعادة بعد اكتمال الطلب. يبقى الطلب مكتملاً، وكل مرتجع سجل دائم لا يمكن تعديله أو حذفه.",
    so: "Diiwaangeli alaabta la soo celiyay kadib dalab la dhammeeyay. Dalabku wuu sii dhammaystiran yahay; celin kastaa waa diiwaan joogto ah oo aan la beddeli karin lamana tirtiri karo.",
  },
  findOrder: { en: "Find a completed order", ar: "ابحث عن طلب مكتمل", so: "Raadi dalab la dhammeeyay" },
  searchBtn: { en: "Search", ar: "بحث", so: "Raadi" },
  completedOrders: { en: "Completed orders", ar: "الطلبات المكتملة", so: "Dalabaadka la dhammeeyay" },
  noCompletedOrders: { en: "No completed orders found.", ar: "لم يتم العثور على طلبات مكتملة.", so: "Lama helin dalabaad la dhammeeyay." },
  orderRef: { en: "Order", ar: "الطلب", so: "Dalabka" },
  customer: { en: "Customer", ar: "العميل", so: "Macmiilka" },
  date: { en: "Date", ar: "التاريخ", so: "Taariikhda" },
  orderTotal: { en: "Order total", ar: "إجمالي الطلب", so: "Wadarta dalabka" },
  returnedSoFar: { en: "Returned so far", ar: "المُرتجع حتى الآن", so: "Inta la celiyay ilaa hadda" },
  netAfterReturns: { en: "Net after returns", ar: "الصافي بعد المرتجعات", so: "Saafiga kadib celinta" },
  open: { en: "Open", ar: "فتح", so: "Fur" },
  backToSearch: { en: "Back to search", ar: "العودة إلى البحث", so: "Ku noqo raadinta" },
  itemsTitle: { en: "Items", ar: "المنتجات", so: "Alaabta" },
  colProduct: { en: "Product", ar: "المنتج", so: "Alaabta" },
  colOrdered: { en: "Ordered", ar: "المطلوب", so: "La dalbaday" },
  colReturned: { en: "Already returned", ar: "أُرجع سابقاً", so: "Hore loo celiyay" },
  colRemaining: { en: "Left to return", ar: "المتبقي للإرجاع", so: "Inta hartay" },
  colUnitPrice: { en: "Unit price", ar: "سعر الوحدة", so: "Qiimaha halbeeg" },
  colReturnNow: { en: "Return now", ar: "إرجاع الآن", so: "Celi hadda" },
  colValue: { en: "Value", ar: "القيمة", so: "Qiimaha" },
  reasonLabel: { en: "Reason for the return (required)", ar: "سبب الإرجاع (مطلوب)", so: "Sababta celinta (waa qasab)" },
  reasonPlaceholder: { en: "e.g. wrong shade, damaged packaging", ar: "مثال: درجة لون خاطئة، عبوة تالفة", so: "tusaale: midab khaldan, baakad dhaawacan" },
  returnAmount: { en: "Return amount (calculated)", ar: "مبلغ المرتجع (محسوب تلقائياً)", so: "Lacagta celinta (si toos ah loo xisaabiyay)" },
  reviewReturn: { en: "Review return", ar: "مراجعة المرتجع", so: "Dib u eeg celinta" },
  editReturn: { en: "Change", ar: "تعديل", so: "Beddel" },
  confirmReturn: { en: "Confirm and record return", ar: "تأكيد وتسجيل المرتجع", so: "Xaqiiji oo diiwaangeli celinta" },
  summaryTitle: { en: "Summary — please check before confirming", ar: "الملخص — يرجى المراجعة قبل التأكيد", so: "Soo koobid — fadlan hubi ka hor xaqiijinta" },
  summaryNote: { en: "Once recorded, a return cannot be changed or deleted.", ar: "بعد التسجيل لا يمكن تعديل المرتجع أو حذفه.", so: "Marka la diiwaangeliyo, celinta lama beddeli karo lamana tirtiri karo." },
  returnRecorded: { en: "Return recorded.", ar: "تم تسجيل المرتجع.", so: "Celinta waa la diiwaangeliyay." },
  historyTitle: { en: "Earlier returns for this order", ar: "المرتجعات السابقة لهذا الطلب", so: "Celintii hore ee dalabkan" },
  noReturnsYet: { en: "No returns recorded for this order.", ar: "لا توجد مرتجعات مسجلة لهذا الطلب.", so: "Dalabkan celin looma diiwaangelin." },
  recordedBy: { en: "Recorded by", ar: "سجّله", so: "Waxaa diiwaangeliyay" },
  nothingLeft: { en: "Everything on this order has already been returned.", ar: "تم إرجاع كل منتجات هذا الطلب.", so: "Wax walba oo dalabkan ku jira waa la celiyay." },
  cannotRecordPlatform: {
    en: "The platform owner can view returns but cannot record them. Returns are recorded by the central supervisor or the branch manager.",
    ar: "يستطيع مالك المنصة عرض المرتجعات دون تسجيلها. يسجّل المرتجعاتِ المشرفُ المركزي أو مدير الفرع.",
    so: "Milkiilaha madasha wuu arki karaa celinta laakiin ma diiwaangelin karo. Celinta waxaa diiwaangeliya kormeeraha guud ama maareeyaha laanta.",
  },
  notCompleted: { en: "Returns can only be recorded for completed orders.", ar: "لا تُسجَّل المرتجعات إلا للطلبات المكتملة.", so: "Celinta waxaa loo diiwaangelin karaa dalabaadka la dhammeeyay oo keliya." },
  errEmpty: { en: "Choose at least one item to return.", ar: "اختر منتجاً واحداً على الأقل للإرجاع.", so: "Dooro ugu yaraan hal alaab oo la celinayo." },
  errTooMany: { en: "You cannot return more than is left on the order.", ar: "لا يمكن إرجاع أكثر من الكمية المتبقية في الطلب.", so: "Ma celin kartid wax ka badan inta dalabka ku hartay." },
  errInvalid: { en: "Quantities must be whole numbers.", ar: "يجب أن تكون الكميات أعداداً صحيحة.", so: "Tirooyinku waa inay ahaadaan tiro dhan." },
  errReason: { en: "Enter a reason for the return.", ar: "أدخل سبب الإرجاع.", so: "Geli sababta celinta." },
  correctionTitle: { en: "Correct the status of this completed order", ar: "تصحيح حالة هذا الطلب المكتمل", so: "Sax xaaladda dalabkan la dhammeeyay" },
  correctionHint: {
    en: "For mistakes only. Possible while the order has no returns. Every correction is recorded with your name, the time and the old and new status.",
    ar: "للأخطاء فقط. متاح ما دام الطلب بلا مرتجعات. يُسجَّل كل تصحيح باسمك ووقته والحالة السابقة والجديدة.",
    so: "Khaladaadka oo keliya. Waa suurtagal inta dalabku celin lahayn. Sax kasta waxaa lagu diiwaangeliyaa magacaaga, waqtiga iyo xaaladdii hore iyo tan cusub.",
  },
  correctionTo: { en: "Change status to", ar: "تغيير الحالة إلى", so: "U beddel xaaladda" },
  correctionConfirm: { en: "Correct status", ar: "تصحيح الحالة", so: "Sax xaaladda" },
  correctionLocked: { en: "This order has returns, so its status can no longer change.", ar: "لهذا الطلب مرتجعات، لذا لا يمكن تغيير حالته.", so: "Dalabkan celin ayuu leeyahay, sidaas darteed xaaladdiisa lama beddeli karo." },
  correctionManagerNote: { en: "Branch managers cannot change completed orders. Ask the central supervisor if a correction is needed.", ar: "لا يستطيع مدير الفرع تغيير الطلبات المكتملة. اطلب من المشرف المركزي إن لزم التصحيح.", so: "Maareeyayaasha laamaha ma beddeli karaan dalabaadka la dhammeeyay. Weydii kormeeraha guud haddii sax loo baahdo." },
  auditTitle: { en: "Status corrections", ar: "تصحيحات الحالة", so: "Saxitaannada xaaladda" },
  noAudit: { en: "No status corrections.", ar: "لا توجد تصحيحات للحالة.", so: "Sax xaaladeed ma jiro." },
  changedBy: { en: "Changed by", ar: "بواسطة", so: "Waxaa beddelay" },
  sampleBanner: {
    en: "Synthetic sample for local UI testing — not a real order, customer or sale. Nothing is saved.",
    ar: "عينة اصطناعية لاختبار الواجهة محلياً — ليست طلباً أو عميلاً أو بيعاً حقيقياً. لا يُحفظ أي شيء.",
    so: "Tusaale macmal ah oo lagu tijaabinayo muuqaalka si maxalli ah — ma aha dalab, macmiil ama iib dhab ah. Waxba lama kaydinayo.",
  },
  previewNoSave: { en: "Local preview — confirming is disabled.", ar: "معاينة محلية — التأكيد معطّل.", so: "Muuqaal maxalli ah — xaqiijintu waa xidhan tahay." },
  netSalesAllTime: { en: "Net sales after returns (all time)", ar: "صافي المبيعات بعد المرتجعات (كل الفترات)", so: "Iibka saafiga ah kadib celinta (waqtiga oo dhan)" },
  ownBranchOnly: { en: "You can record returns for your branch only.", ar: "يمكنك تسجيل المرتجعات لفرعك فقط.", so: "Waxaad celin u diiwaangelin kartaa laantaada oo keliya." },
  openingBranch: { en: "Opening your branch…", ar: "جارٍ فتح فرعك…", so: "Laantaada ayaa la furayaa…" },
  openBranchLink: { en: "Open your branch", ar: "افتح فرعك", so: "Fur laantaada" },
  st_pending: { en: "Pending", ar: "قيد الانتظار", so: "Sugitaan" },
  st_confirmed: { en: "Confirmed", ar: "مؤكد", so: "La xaqiijiyay" },
  st_preparing: { en: "Preparing", ar: "قيد التحضير", so: "Waa la diyaarinayaa" },
  st_ready: { en: "Ready", ar: "جاهز", so: "Diyaar" },
  st_out_for_delivery: { en: "Out for delivery", ar: "خرج للتوصيل", so: "Waa la keenayaa" },
  st_completed: { en: "Completed", ar: "مكتمل", so: "La dhammeeyay" },
  st_cancelled: { en: "Cancelled", ar: "ملغى", so: "La joojiyay" },
} as const;

export type BranchConsoleKey = keyof typeof MESSAGES;

export function branchConsoleText(key: BranchConsoleKey, locale: string, vars?: Record<string, string | number>): string {
  const entry = MESSAGES[key];
  let text: string = (entry as Record<string, string>)[locale] ?? entry.en;
  if (vars) for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, String(v));
  return text;
}

/**
 * Messages whose wording depends on the NUMBER (EN: one/other; AR: one/two/few/many/other; SO:
 * one/other), chosen with Intl.PluralRules on the numeric value. {count} is filled with the already
 * formatted number. Missing categories fall back to "other".
 */
type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };
const PLURALS = {
  /** Order counter above the central orders list. Somali keeps "dalab" for every number (a counted noun stays singular). */
  ordersShown: {
    en: { one: "1 order", other: "{count} orders" },
    ar: { one: "طلب واحد", two: "طلبان", few: "{count} طلبات", many: "{count} طلباً", other: "{count} طلب" },
    so: { one: "1 dalab", other: "{count} dalab" },
  },
  /** Link inside ordersUnassignedNote; the pronoun follows the number of orders. */
  assignThem: {
    en: { one: "Assign it", other: "Assign them" },
    ar: { one: "إسناده", two: "إسنادهما", other: "إسنادها" },
    so: { one: "Laan u qoondee", other: "Laan u qoondee" },
  },
  ordersUnassignedNote: {
    en: { one: "1 earlier order has no branch yet, so it is not listed here.", other: "{count} earlier orders have no branch yet, so they are not listed here." },
    ar: {
      one: "طلب سابق واحد لم يُسنَد إلى فرع بعد، لذلك لا يظهر هنا.",
      two: "طلبان سابقان لم يُسنَدا إلى فرع بعد، لذلك لا يظهران هنا.",
      few: "{count} طلبات سابقة لم تُسنَد إلى فرع بعد، لذلك لا تظهر هنا.",
      many: "{count} طلبًا سابقًا لم يُسنَد إلى فرع بعد، لذلك لا تظهر هنا.",
      other: "{count} طلب سابق لم يُسنَد إلى فرع بعد، لذلك لا تظهر هنا.",
    },
    so: {
      one: "1 dalab oo hore weli laan looma qoondayn, sidaas darteed halkan kuma jiro.",
      other: "{count} dalab oo hore weli laan looma qoondayn, sidaas darteed halkan kuma jiraan.",
    },
  },
} satisfies Record<string, Record<"en" | "ar" | "so", PluralForms>>;

export type BranchConsolePluralKey = keyof typeof PLURALS;

export function branchConsolePlural(key: BranchConsolePluralKey, locale: string, count: number, formattedCount: string = String(count)): string {
  const forms = (PLURALS[key] as Record<string, PluralForms>)[locale] ?? PLURALS[key].en;
  const category = new Intl.PluralRules(locale === "so" ? "so" : locale).select(count);
  const text = forms[category] ?? forms.other;
  return text.replaceAll("{count}", formattedCount);
}
