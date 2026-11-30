import { Business, Category, Subcategory } from "./types";

export const seedCategories: Category[] = [["غذا و نوشیدنی","food","🍽️"],["خرید و فروشگاه","shopping","🛍️"],["مد و پوشاک","fashion","👗"],["زیبایی و مراقبت","beauty","💄"],["سلامت و درمان","health","🩺"],["آموزش و مهارت","education","🎓"],["خانه و دکوراسیون","home","🛋️"],["خودرو و حمل‌ونقل","automotive","🚗"],["سفر و اقامت","travel","✈️"],["ورزش و تفریح","sport","🏃"],["هنر و فرهنگ","culture","🎨"],["خدمات فنی","technical","🔧"],["کسب‌وکار و بازاریابی","business","📣"],["فناوری","technology","💻"],["مالی و حسابداری","finance","💳"],["حقوقی","legal","⚖️"],["املاک و ساختمان","real-estate","🏠"],["مراسم و رویداد","events","🎉"],["کودک و خانواده","family","🧸"],["حیوانات خانگی","pets","🐾"],["کشاورزی و دامپروری","agriculture","🌱"],["صنعت و تولید","industry","🏭"],["رسانه و چاپ","media","📰"],["نظافت و خدمات منزل","cleaning","✨"],["مهاجرت و ویزا","immigration","🌍"],["کاریابی و منابع انسانی","jobs-hr","👥"],["باربری و لجستیک","logistics","📦"],["عمده‌فروشی و بازرگانی","wholesale","🏪"],["خدمات دولتی و اداری","government","🏛️"],["امنیت و حفاظتی","security","🛡️"],["اجتماعی و مذهبی","social-religious","🤝"],["محیط‌زیست و بازیافت","environment","♻️"],["عروس و داماد","bridal","💍"],["تجهیزات پزشکی","medical-equipment","⚕️"],["بانک و پرداخت","banking","🏦"],["ترجمه و زبان","translation","🗣️"],["دفاتر کار و خدمات سازمانی","office-services","🏢"],["خدمات شهری و عمومی","public-services","🚌"],["انرژی و تأسیسات حیاتی","utilities","⚡"],["تامین و توزیع","supply","🚚"],["فروشگاه‌های آنلاین","online-shops","🛒"]].map(([name, slug, icon], index) => ({ id: "c" + (index + 1), name, slug, icon }));

const categorySubcategories: Record<string, Array<[string, string]>> = {"c1":[["کافه","cafe"],["رستوران","restaurant"],["فست‌فود","fast-food"],["ساندویچی","sandwich"],["بیکری و شیرینی","bakery"],["نانوایی","bakery-shop"],["کترینگ","catering"],["آبمیوه و بستنی","juice-icecream"],["غذای سنتی","traditional-food"],["پیتزا","pizza"],["رستوران ملل","international-food"],["قنادی","confectionery"]],"c2":[["سوپرمارکت","supermarket"],["هایپرمارکت","hypermarket"],["مال و مرکز خرید","shopping-mall"],["پاساژ","passage"],["فروشگاه زنجیره‌ای","chain-store"],["طلافروشی و جواهر","gold-jewelry"],["لوازم خانگی","home-appliances"],["لوازم آرایشی","cosmetics"],["کتاب‌فروشی","bookstore"],["لوازم تحریر","stationery"],["هدیه و کادو","gift"],["گل‌فروشی","flower-shop"],["فروشگاه کودک","baby-store"],["لوازم ورزشی","sports-store"],["فروشگاه ساز و آلات موسیقی","music-store"]],"c3":[["لباس زنانه","womens-clothing"],["لباس مردانه","mens-clothing"],["لباس کودک","kids-clothing"],["کیف و کفش","bags-shoes"],["پارچه","fabric"],["خیاطی","tailoring"],["مزون عروس","bridal-boutique"],["شال و روسری","scarves"],["لباس زیر","underwear"],["بوتیک","boutique"],["لباس ورزشی","sportswear"]],"c4":[["آرایشگاه زنانه","womens-salon"],["آرایشگاه مردانه","mens-salon"],["میکاپ آرتیست","makeup-artist"],["کراتین مو","hair-keratin"],["متخصص رنگ مو","hair-color"],["ناخن‌کار","nail-salon"],["مژه و ابرو","lashes-brows"],["پاکسازی پوست","skin-care"],["اسپا و ماساژ","spa-massage"],["آرایش عروس","bridal-makeup"],["لیزر و زیبایی","laser-beauty"]],"c5":[["پزشک عمومی","general-doctor"],["پزشک متخصص","specialist-doctor"],["دندان‌پزشکی","dentistry"],["داروخانه","pharmacy"],["آزمایشگاه","laboratory"],["فیزیوتراپی","physiotherapy"],["روان‌شناسی","psychology"],["تغذیه و رژیم","nutrition"],["چشم‌پزشکی","ophthalmology"],["مامایی","midwifery"],["گفتاردرمانی","speech-therapy"],["پرستاری در منزل","home-nursing"]],"c6":[["آموزش زبان","language"],["کنکور و تقویتی","exam-prep"],["معلم خصوصی","private-teacher"],["معلم ابتدایی","elementary-teacher"],["تدریس دانشگاهی","university-tutor"],["موسیقی","music-class"],["هنر","art-class"],["برنامه‌نویسی","coding"],["مهارت‌های شغلی","career-skills"],["آموزش رانندگی","driving-school"],["مهدکودک","kindergarten"],["آموزش آنلاین","online-course"]],"c7":[["مبلمان","furniture"],["دکوراسیون داخلی","interior-design"],["لوازم خانگی","home-appliances"],["دکور و اکسسوری","decor"],["کابینت","cabinetry"],["گل و گیاه","plants"],["پرده","curtains"],["فرش و موکت","carpet"],["نورپردازی","lighting"],["تشک و کالای خواب","mattress"],["آشپزخانه","kitchen"]],"c8":[["تعمیر خودرو","car-repair"],["کارواش","car-wash"],["لاستیک و رینگ","tires"],["قطعات خودرو","auto-parts"],["کرایه خودرو","car-rental"],["موتورسیکلت","motorcycle"],["باطری‌سازی","battery"],["نقاشی خودرو","auto-paint"],["آموزش رانندگی","driving-school"],["معاینه فنی","technical-inspection"],["یدک‌کش","tow-truck"],["مکانیک سیار","mobile-mechanic"]],"c9":[["هتل","hotel"],["اقامتگاه بوم‌گردی","eco-lodge"],["آژانس مسافرتی","travel-agency"],["تور","tour"],["بلیط","tickets"],["راهنمای گردشگری","tour-guide"],["رزرو اقامت","accommodation"],["کمپینگ","camping"],["ویلا و سوئیت","villa-rental"],["ترانسفر فرودگاهی","airport-transfer"]],"c10":[["باشگاه بدنسازی","gym"],["سوارکاری","equestrian"],["فوتبال","football"],["یوگا","yoga"],["شنا","swimming"],["لوازم کوهنوردی","mountaineering"],["رزمی","martial-arts"],["تنیس","tennis"],["دوچرخه‌سواری","cycling"],["ورزش بانوان","women-sport"],["بولینگ و بیلیارد","bowling-billiards"]],"c11":[["گالری","gallery"],["عکاسی","photography"],["سینما و تئاتر","cinema-theater"],["کتاب و نشر","publishing"],["صنایع‌دستی","handicraft"],["موسیقی","music"],["نقاشی","painting"],["مجسمه‌سازی","sculpture"],["آموزشگاه هنر","art-school"]],"c12":[["تأسیسات","installations"],["برق‌کاری","electrician"],["لوله‌کشی","plumbing"],["نجاری","carpentry"],["تعمیرات لوازم","appliance-repair"],["قفل و کلید","locksmith"],["جوشکاری","welding"],["تعمیر کولر","air-conditioning"],["شیشه‌بری","glasswork"],["نقاشی ساختمان","building-painting"],["نصب آسانسور","elevator-installation"]],"c13":[["دیجیتال مارکتینگ","digital-marketing"],["مدیریت اینستاگرام","instagram-management"],["تولید محتوا","content-production"],["سئو","seo"],["برندسازی","branding"],["طراحی سایت","web-design"],["تبلیغات","advertising"],["مشاوره کسب‌وکار","business-consulting"],["ادمین شبکه‌های اجتماعی","social-media-manager"],["طراحی گرافیک","graphic-design"],["بازاریابی تلفنی","telemarketing"],["روابط عمومی","public-relations"]],"c14":[["فروشگاه موبایل","mobile-store"],["تعمیرات موبایل","mobile-repair"],["خدمات کامپیوتری","computer-services"],["نرم‌افزار","software"],["امنیت شبکه","cybersecurity"],["هوش مصنوعی","ai"],["فروشگاه لوازم جانبی","accessories"],["دوربین مداربسته","cctv"],["گیمینگ","gaming"],["طراحی اپلیکیشن","app-development"],["خدمات ابری","cloud-services"]],"c15":[["حسابداری","accounting"],["حسابرسی","audit"],["بیمه","insurance"],["وام و اعتبار","credit"],["مشاوره مالی","financial-advice"],["صرافی","exchange"],["خدمات مالیاتی","tax"],["کارگزاری","brokerage"],["مشاوره سرمایه‌گذاری","investment"],["اظهارنامه مالیاتی","tax-return"]],"c16":[["وکیل","lawyer"],["دفتر اسناد رسمی","notary"],["مشاوره حقوقی","legal-consulting"],["ثبت شرکت","company-registration"],["داوری","arbitration"],["مهاجرت","immigration"],["ثبت اختراع","patent"],["امور خانواده","family-law"],["وکیل ملکی","property-law"],["وکیل کیفری","criminal-law"]],"c17":[["مشاور املاک","real-estate-agency"],["معماری","architecture"],["ساخت‌وساز","construction"],["دکوراسیون","renovation"],["مصالح ساختمانی","building-materials"],["تأسیسات ساختمان","building-installations"],["اجاره ملک","property-rental"],["ارزیابی ملک","property-valuation"],["پیمانکاری","contracting"],["مدیریت ساختمان","building-management"]],"c18":[["تشریفات","ceremony"],["تالار","hall"],["برگزاری نمایشگاه","exhibition"],["گل‌آرایی","floristry"],["موسیقی مراسم","event-music"],["عکاسی مراسم","event-photography"],["کیک و دسر مراسم","event-cake"],["اجاره تجهیزات","event-rental"],["مجری و گوینده","event-host"]],"c19":[["مهدکودک","kindergarten"],["اسباب‌بازی","toys"],["مشاوره خانواده","family-consulting"],["لباس کودک","kids-fashion"],["کلاس کودک","kids-class"],["پرستاری کودک","childcare"],["سیسمونی","baby-essentials"],["خدمات مادر و کودک","mother-baby"],["مشاوره ازدواج","marriage-consulting"],["سالمندان","elderly-care"]],"c20":[["کلینیک حیوانات","vet"],["دامپزشکی","veterinary"],["پت‌شاپ","pet-shop"],["پانسیون حیوانات","pet-boarding"],["آرایش حیوانات","pet-grooming"],["غذای حیوانات","pet-food"],["آموزش حیوانات","pet-training"],["واکسیناسیون حیوانات","pet-vaccine"],["پرورش حیوانات","pet-breeding"],["خدمات حیوانات خیابانی","street-animal-care"]],"c21":[["نهال و گلخانه","nursery"],["ماشین‌آلات کشاورزی","farm-machinery"],["محصولات ارگانیک","organic"],["دام و طیور","livestock"],["خدمات باغبانی","gardening"],["زنبورداری","beekeeping"],["بذر و کود","seeds-fertilizer"],["فروش محصولات کشاورزی","farm-products"],["دامپزشکی دام","farm-vet"],["خوراک دام","animal-feed"]],"c22":[["کارخانه","factory"],["قطعات صنعتی","industrial-parts"],["ماشین‌آلات","machinery"],["بسته‌بندی","packaging"],["مواد اولیه","raw-materials"],["تولید سفارشی","custom-production"],["تجهیزات ایمنی","safety-equipment"],["خدمات پیمانکاری","industrial-contracting"],["تولید مواد غذایی","food-manufacturing"],["تولید پوشاک","garment-manufacturing"]],"c23":[["چاپخانه","printing"],["طراحی گرافیک","graphic-design"],["خبرگزاری","news-agency"],["استودیو","studio"],["تبلیغات محیطی","outdoor-ads"],["ترجمه","translation"],["تولید ویدئو","video-production"],["رسانه دیجیتال","digital-media"],["چاپ سه‌بعدی","3d-printing"]],"c24":[["نظافت منزل","home-cleaning"],["قالیشویی","carpet-cleaning"],["اسباب‌کشی","moving"],["خدمات باغبانی","home-gardening"],["خدمات پرستاری","home-care"],["خدمات خشکشویی","laundry"],["مبارزه با آفات","pest-control"],["تعمیرات منزل","home-maintenance"],["خدمات اتو","ironing"],["شست‌وشوی مبل","upholstery-cleaning"]],"c25":[["مشاوره مهاجرت","immigration-consulting"],["مهاجرت تحصیلی","study-abroad"],["ویزای کاری","work-visa"],["ویزای توریستی","tourist-visa"],["اقامت و سرمایه‌گذاری","residency-investment"],["ثبت شرکت در خارج","foreign-company"],["پذیرش دانشگاه","university-admission"],["خدمات سفارت","embassy-services"],["ترجمه مدارک مهاجرتی","immigration-translation"],["آزمون آیلتس و PTE","ielts-pte"],["شهروندی و تابعیت","citizenship"],["موسسه مهاجرتی","immigration-institute"]],"c26":[["کاریابی","job-agency"],["استخدام و جذب نیرو","recruitment"],["مشاوره منابع انسانی","hr-consulting"],["هد‌هانتینگ","headhunting"],["مشاوره شغلی","career-coaching"],["رزومه و CV","resume-writing"],["آزمون استخدامی","employment-exam"],["نیروی خدماتی","staffing"],["حقوق و دستمزد","payroll"],["کارآموزی","internship"],["آموزش سازمانی","corporate-training"]],"c27":[["باربری شهری","city-cargo"],["پیک موتوری","motorcycle-delivery"],["پیک وانت و کامیون","truck-delivery"],["اسباب‌کشی","moving-service"],["انبارداری","warehousing"],["بسته‌بندی","packing"],["حمل‌ونقل بین‌المللی","international-shipping"],["ترخیص کالا","customs-clearance"],["نمایندگی پست","postal-agency"],["حمل اثاثیه","furniture-moving"],["اجاره کامیون","truck-rental"]],"c28":[["عمده‌فروشی مواد غذایی","food-wholesale"],["عمده‌فروشی پوشاک","fashion-wholesale"],["عمده‌فروشی لوازم خانگی","appliance-wholesale"],["عمده‌فروشی موبایل","mobile-wholesale"],["بازرگانی و واردات","import-trade"],["صادرات","export-trade"],["پخش و توزیع","distribution"],["تامین کالا","procurement"],["نمایندگی برند","brand-distribution"],["بازار عمده‌فروشان","wholesale-market"]],"c29":[["دفتر پیشخوان دولت","government-counter"],["خدمات الکترونیک قضایی","judicial-services"],["پلیس +۱۰","police-services"],["خدمات مالیاتی","government-tax"],["خدمات شهرداری","municipal-services"],["ثبت احوال و شناسنامه","civil-registry"],["خدمات گذرنامه","passport-services"],["دفتر خدمات بیمه","insurance-office"],["خدمات پستی","postal-services"],["دفتر خدمات خودرو","vehicle-services"]],"c30":[["نگهبانی","guarding"],["شرکت حفاظتی","security-company"],["دوربین مداربسته","cctv-installation"],["دزدگیر و اعلام سرقت","alarm-systems"],["کنترل تردد","access-control"],["گاوصندوق و قفل","safe-lock"],["ایمنی و آتش‌نشانی","fire-safety"],["اسکورت و بادیگارد","bodyguard"],["حفاظت فیزیکی","physical-security"],["مشاوره امنیت","security-consulting"]],"c31":[["مسجد و حسینیه","mosque"],["مراسم مذهبی","religious-ceremony"],["مدرسه علوم دینی","religious-school"],["خیریه","charity"],["موسسه نیکوکاری","nonprofit"],["وقف و امور خیریه","endowment"],["کلاس قرآن","quran-class"],["خدمات کفن و دفن","funeral-services"],["آرامستان","cemetery"]],"c32":[["بازیافت","recycling"],["خرید ضایعات","scrap"],["جمع‌آوری پسماند","waste-collection"],["تصفیه آب و فاضلاب","water-treatment"],["مشاوره محیط‌زیست","environment-consulting"],["انرژی خورشیدی","solar-energy"],["فضای سبز","landscaping"],["سم‌پاشی محیطی","environmental-pest-control"],["پاکسازی صنعتی","industrial-cleaning"]],"c33":[["لباس عروس","wedding-dress"],["کت‌وشلوار داماد","groom-suit"],["مزون","bridal-boutique"],["آرایش عروس","bridal-beauty"],["آتلیه عروس","bridal-studio"],["دسته‌گل عروس","bridal-bouquet"],["کارت عروسی","wedding-invitation"],["ماشین عروس","wedding-car"],["کیک عروسی","wedding-cake"],["اجاره تجهیزات عروسی","wedding-rental"]],"c34":[["تجهیزات پزشکی","medical-devices"],["تجهیزات دندان‌پزشکی","dental-equipment"],["عینک و اپتیک","optical"],["سمعک","hearing-aid"],["ارتوپدی فنی","orthopedic"],["ویلچر و تجهیزات توانبخشی","rehab-equipment"],["ملزومات مصرفی پزشکی","medical-consumables"],["مکمل و ویتامین","supplements"],["اکسیژن و تجهیزات تنفسی","oxygen-equipment"],["اجاره تجهیزات پزشکی","medical-rental"]],"c35":[["شعبه بانک","bank-branch"],["دستگاه خودپرداز","atm"],["درگاه و کارتخوان","payment-terminal"],["انتقال وجه","money-transfer"],["مشاوره وام","loan-consulting"],["سرمایه‌گذاری","investment-services"],["بورس و کارگزاری","stock-brokerage"],["پرداخت بین‌المللی","international-payment"],["فین‌تک","fintech"],["ارز دیجیتال","digital-currency"]],"c36":[["ترجمه رسمی","official-translation"],["ترجمه تخصصی","specialized-translation"],["مترجم شفاهی","interpreter"],["ترجمه همزمان","simultaneous-translation"],["ترجمه مدارک","document-translation"],["ویراستاری","editing"],["زبان اشاره","sign-language"],["زیرنویس و دوبله","subtitling"],["بومی‌سازی محتوا","localization"]],"c37":[["دفتر کار اشتراکی","coworking"],["اجاره اتاق جلسه","meeting-room"],["مرکز کسب‌وکار","business-center"],["دفتر مجازی","virtual-office"],["خدمات منشی","secretarial"],["اجاره سالن همایش","conference-hall"],["مرکز تماس","call-center"],["خدمات منابع اداری","office-admin"]],"c38":[["تاکسی تلفنی","phone-taxi"],["تاکسی اینترنتی","online-taxi"],["سرویس مدارس","school-transport"],["ترانسفر فرودگاه","airport-transfer"],["اتوبوس و مینی‌بوس","bus-rental"],["اجاره موتور","motorcycle-rental"],["خدمات حمل شهری","urban-transport"],["پارکینگ","parking"]],"c39":[["برق اضطراری و ژنراتور","generator"],["پنل خورشیدی","solar-panels"],["تأسیسات گاز","gas-installation"],["پمپ و موتور آب","water-pump"],["تأسیسات حرارتی","heating"],["تأسیسات سرمایشی","cooling"],["شارژر خودرو برقی","ev-charger"],["فروش سوخت و گاز","fuel-services"]],"c40":[["تامین مواد اولیه","raw-material-supply"],["تامین تجهیزات صنعتی","industrial-supply"],["نمایندگی فروش","sales-agency"],["نمایندگی خدمات","service-agency"],["توزیع‌کننده محلی","local-distributor"],["لجستیک زنجیره تامین","supply-chain"],["خرید سازمانی","corporate-procurement"],["تامین کالای وارداتی","imported-goods"]],"c41":[["فروشگاه اینترنتی عمومی","general-online-store"],["فروشگاه اینستاگرامی","instagram-shop"],["آنلاین‌شاپ پوشاک","online-fashion"],["آنلاین‌شاپ لوازم آرایشی","online-cosmetics"],["آنلاین‌شاپ طلا و جواهر","online-gold-jewelry"],["آنلاین‌شاپ لوازم خانگی","online-home-appliances"],["آنلاین‌شاپ موبایل و دیجیتال","online-electronics"],["آنلاین‌شاپ مواد غذایی","online-grocery"],["آنلاین‌شاپ صنایع‌دستی","online-handicraft"],["فروش محصولات دیجیتال","digital-products-store"],["فروشگاه B2B","b2b-online-store"],["فروشگاه محلی آنلاین","local-online-store"],["فروشگاه کودک آنلاین","online-baby-store"],["فروشگاه ورزشی آنلاین","online-sports-store"],["کتاب‌فروشی آنلاین","online-bookstore"],["فروشگاه هدیه آنلاین","online-gift-store"],["فروشگاه پیش‌فروش و سفارشی","preorder-store"],["مارکت‌پلیس و فروشنده آنلاین","marketplace-seller"]]};

categorySubcategories.c10.push(["فروشگاه لوازم سوارکاری", "equestrian-supplies"]);

export const seedSubcategories: Subcategory[] = Object.entries(categorySubcategories).flatMap(
  ([category_id, items], categoryIndex) =>
    items.map(([name, slug], itemIndex) => ({
      id: `s${categoryIndex + 1}-${itemIndex + 1}`,
      category_id,
      name,
      slug,
    })),
);

export const seedBusinesses: Business[] = [
  {
    id: "b1",
    name: "باشگاه سوارکاری آفتاب",
    city_id: "mashhad",
    business_type: "physical",
    category_id: "c10",
    subcategory_id: "s10-2",
    address: "مشهد، بلوار وکیل‌آباد",
    lat: 36.297,
    lng: 59.556,
    phone: "09150000000",
    social_links: null,
    instagram: "aftab_equestrian",
    telegram: "aftab_equestrian",
    bale: "aftab_equestrian",
    whatsapp: "989150000000",
    neshan: null,
    hours: "۸ تا ۲۰",
    price_tier: 2,
    is_supporter: true,
    status: "approved",
    created_at: new Date().toISOString(),
  },
  {
    id: "b2",
    name: "کافه نمور",
    city_id: "mashhad",
    business_type: "physical",
    category_id: "c1",
    subcategory_id: "s1-1",
    address: "مشهد، احمدآباد",
    lat: 36.303,
    lng: 59.588,
    phone: "05100000000",
    social_links: null,
    instagram: "namoor.cafe",
    telegram: "namoorcafe",
    bale: "namoorcafe",
    whatsapp: "985100000000",
    neshan: null,
    hours: "۹ تا ۲۳",
    price_tier: 1,
    is_supporter: false,
    status: "approved",
    created_at: new Date().toISOString(),
  },
  {
    id: "go2china",
    name: "گو تو چاینا",
    city_id: "mashhad",
    business_type: "physical",
    category_id: "c25",
    subcategory_id: "s25-12",
    address: null,
    lat: null,
    lng: null,
    phone: "09172609276",
    social_links: {
      instagram: "https://www.instagram.com/go2china.ir",
      telegram_group: "https://t.me/chinastudygp",
      telegram_channel: "https://t.me/go2chinaa",
      whatsapp: "https://wa.me/989172609276",
      bale: "http://ble.ir/go2china",
    },
    instagram: null,
    telegram: null,
    bale: null,
    whatsapp: null,
    neshan: "https://nshn.ir/77rb1-5c0JGUP0",
    hours: "پاسخ‌گویی آنلاین",
    price_tier: null,
    is_supporter: false,
    status: "approved",
    image_url: "/go2china-sample.jpeg",
    created_at: new Date().toISOString(),
  },
];
