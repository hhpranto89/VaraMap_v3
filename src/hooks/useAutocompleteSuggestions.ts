import { useCallback, useEffect, useRef, useState } from 'react';
import { DHAKA_STOP_COORDS } from '../lib/dhakaStopCoords';
import { isInsideDhakaBounds } from '../lib/fareEngine';
import type { BusStop, FaresConfig, Language } from '../types/fares';

export interface PlaceSuggestion {
  id: string;
  mainText: string;
  secondaryText?: string;
  categoryLabel?: string;
  lat: number;
  lng: number;
  source: 'local-stop' | 'osm';
  osmKey?: string;
  osmValue?: string;
}

interface PhotonFeature {
  properties?: {
    osm_id?: number;
    osm_type?: string;
    osm_key?: string;
    osm_value?: string;
    type?: string;
    name?: string;
    street?: string;
    housenumber?: string;
    district?: string;
    city?: string;
    state?: string;
    county?: string;
    suburb?: string;
  };
  geometry?: {
    coordinates?: [number, number];
  };
}

interface PhotonResponse {
  features?: PhotonFeature[];
}

interface NominatimItem {
  place_id?: number;
  osm_type?: string;
  osm_id?: number;
  lat?: string;
  lon?: string;
  name?: string;
  display_name?: string;
  category?: string;
  type?: string;
  address?: {
    amenity?: string;
    building?: string;
    office?: string;
    shop?: string;
    road?: string;
    neighbourhood?: string;
    quarter?: string;
    suburb?: string;
    city_district?: string;
    city?: string;
    town?: string;
  };
}

export interface UseAutocompleteSuggestionsReturn {
  suggestions: PlaceSuggestion[];
  isLoading: boolean;
  isLoadingMore: boolean;
  hasSearchedDeep: boolean;
  hasCompletedSearch: boolean;
  error: Error | null;
  searchMore: () => void;
  retry: () => void;
  resetSession: () => void;
}

const photonCache = new Map<string, PlaceSuggestion[]>();
const nominatimCache = new Map<string, PlaceSuggestion[]>();

interface DirectoryEntry {
  key: string;
  en: string;
  bn: string;
  catBn?: string;
  catEn?: string;
  aliases?: string[];
}

// Bilingual Dhaka gazetteer (~195 major stops, areas, metro stations, universities, hospitals, malls)
const DHAKA_PLACE_DIRECTORY: DirectoryEntry[] = [
  // Mirpur & Cantonment
  { key: 'mirpur 10', en: 'Mirpur 10', bn: 'মিরপুর ১০', aliases: ['mirpur ten', 'golchottor', 'গোলচত্বর'] },
  { key: 'mirpur 1', en: 'Mirpur 1', bn: 'মিরপুর ১', aliases: ['mirpur one'] },
  { key: 'mirpur 2', en: 'Mirpur 2', bn: 'মিরপুর ২', aliases: ['mirpur two'] },
  { key: 'mirpur 11', en: 'Mirpur 11', bn: 'মিরপুর ১১' },
  { key: 'mirpur 12', en: 'Mirpur 12', bn: 'মিরপুর ১২' },
  { key: 'mirpur 13', en: 'Mirpur 13', bn: 'মিরপুর ১৩' },
  { key: 'mirpur 14', en: 'Mirpur 14', bn: 'মিরপুর ১৪' },
  { key: 'mirpur dohs', en: 'Mirpur DOHS', bn: 'মিরপুর ডিওএইচএস', aliases: ['dohs mirpur', 'মিরপুর ডিওএইচ'] },
  { key: 'mirpur stadium', en: 'Sher-e-Bangla Stadium', bn: 'মিরপুর স্টেডিয়াম', aliases: ['mirpur stadium', 'মিরপুর স্টেডিয়াম'] },
  { key: 'mirpur zoo', en: 'Mirpur Zoo', bn: 'মিরপুর চিড়িয়াখানা', aliases: ['national zoo', 'chiriakhana', 'চিড়িয়াখানা'] },
  { key: 'botanical garden', en: 'Botanical Garden', bn: 'বোটানিক্যাল গার্ডেন' },
  { key: 'pallabi', en: 'Pallabi', bn: 'পল্লবী', aliases: ['palabi', 'pollobi'] },
  { key: 'purobi', en: 'Purobi', bn: 'পূরবী' },
  { key: 'kalshi', en: 'Kalshi', bn: 'কালশী', aliases: ['kalsi'] },
  { key: 'duaripara', en: 'Duaripara', bn: 'দুয়ারীপাড়া' },
  { key: 'rupnagar', en: 'Rupnagar', bn: 'রূপনগর' },
  { key: 'paikpara', en: 'Paikpara', bn: 'পাইকপাড়া' },
  { key: 'darus salam', en: 'Darus Salam', bn: 'দারুস সালাম', aliases: ['darussalam'] },
  { key: 'pirerbag', en: 'Pirerbag', bn: 'পীরেরবাগ', aliases: ['pirerbagh'] },
  { key: 'monipur', en: 'Monipur', bn: 'মণিপুর' },
  { key: 'ahmed nagar', en: 'Ahmed Nagar', bn: 'আহমেদ নগর' },
  { key: 'sony cinema hall', en: 'Sony Cinema Hall', bn: 'সনি সিনেমা হল', aliases: ['sony square', 'সনি স্কয়ার'] },
  { key: 'ansar camp', en: 'Ansar Camp', bn: 'আনসার ক্যাম্প' },
  { key: 'kazipara', en: 'Kazipara', bn: 'কাজীপাড়া', aliases: ['kajipara'] },
  { key: 'shewrapara', en: 'Shewrapara', bn: 'শেওড়াপাড়া', aliases: ['seorapara', 'sheorapara'] },
  { key: 'taltola', en: 'Taltola', bn: 'তালতলা' },
  { key: 'agargaon', en: 'Agargaon', bn: 'আগারগাঁও', aliases: ['agargoan'] },
  { key: 'idb bhaban', en: 'IDB Bhaban', bn: 'আইডিবি ভবন', aliases: ['idb', 'bcs computer city', 'আইডিবি'] },
  { key: 'ecb square', en: 'ECB Square', bn: 'ইসিবি চত্বর', aliases: ['ecb', 'ecb chattar', 'ইসিবি'] },
  { key: 'manikdi', en: 'Manikdi', bn: 'মানিকদী' },
  { key: 'matikata', en: 'Matikata', bn: 'মাটিকাটা' },
  { key: 'vashantek', en: 'Vashantek', bn: 'ভাষানটেক', aliases: ['bhashantek'] },
  { key: 'ibrahimpur', en: 'Ibrahimpur', bn: 'ইব্রাহিমপুর' },
  { key: 'kafrul', en: 'Kafrul', bn: 'কাফরুল' },
  { key: 'kachukhet', en: 'Kachukhet', bn: 'কচুক্ষেত' },
  { key: 'dhaka cantonment', en: 'Dhaka Cantonment', bn: 'ঢাকা ক্যান্টনমেন্ট', aliases: ['cantonment', 'সেনানিবাস'] },

  // Gabtoli - Savar - Shyamoli - Dhanmondi - Mohammadpur
  { key: 'gabtoli', en: 'Gabtoli', bn: 'গাবতলী', aliases: ['gabtoly', 'gabtali'] },
  { key: 'amin bazar', en: 'Amin Bazar', bn: 'আমিনবাজার', aliases: ['aminbazar'] },
  { key: 'hemayetpur', en: 'Hemayetpur', bn: 'হেমায়েতপুর' },
  { key: 'savar', en: 'Savar', bn: 'সাভার' },
  { key: 'technical', en: 'Technical', bn: 'টেকনিক্যাল' },
  { key: 'kallyanpur', en: 'Kallyanpur', bn: 'কল্যাণপুর', aliases: ['kalyanpur', 'kollanpur', 'kallayanpur'] },
  { key: 'shyamoli', en: 'Shyamoli', bn: 'শ্যামলী', aliases: ['shamoli', 'shyamoly', 'syamoli'] },
  { key: 'shishu mela', en: 'Shishu Mela', bn: 'শিশুমেলা', aliases: ['shishumela'] },
  { key: 'college gate', en: 'College Gate', bn: 'কলেজ গেট', aliases: ['collegegate'] },
  { key: 'asad gate', en: 'Asad Gate', bn: 'আসাদ গেট', aliases: ['asadgate'] },
  { key: 'mohammadpur', en: 'Mohammadpur', bn: 'মোহাম্মদপুর', aliases: ['mohamadpur', 'mdpur'] },
  { key: 'adabor', en: 'Adabor', bn: 'আদাবর' },
  { key: 'ring road', en: 'Ring Road', bn: 'রিং রোড (মোহাম্মদপুর)' },
  { key: 'japan garden city', en: 'Japan Garden City', bn: 'জাপান গার্ডেন সিটি' },
  { key: 'shia mosque', en: 'Shia Mosque', bn: 'শিয়া মসজিদ', aliases: ['shia masjid'] },
  { key: 'tajmahal road', en: 'Tajmahal Road', bn: 'তাজমহল রোড', aliases: ['tazmahal road'] },
  { key: 'town hall', en: 'Town Hall Mohammadpur', bn: 'টাউন হল (মোহাম্মদপুর)' },
  { key: 'kaderabad', en: 'Kaderabad Housing', bn: 'কাদেরাবাদ হাউজিং' },
  { key: 'bosila', en: 'Bosila', bn: 'বসিলা', aliases: ['boshila', 'washpur', 'বছিলা'] },
  { key: 'lalmatia', en: 'Lalmatia', bn: 'লালমাটিয়া', aliases: ['lalmotiya', 'lalmatiya'] },
  { key: 'rayerbazar', en: 'Rayerbazar', bn: 'রায়েরবাজার', aliases: ['rayer bazar'] },
  { key: 'dhanmondi 27', en: 'Dhanmondi 27', bn: 'ধানমন্ডি ২৭', aliases: ['d27', 'danmondi 27', 'dhanmndi 27'] },
  { key: 'dhanmondi 32', en: 'Dhanmondi 32', bn: 'ধানমন্ডি ৩২', aliases: ['d32', 'danmondi 32', 'dhanmndi 32'] },
  { key: 'dhanmondi 15', en: 'Dhanmondi 15', bn: 'ধানমন্ডি ১৫', aliases: ['d15', 'danmondi 15', 'dhanmndi 15'] },
  { key: 'satmasjid road', en: 'Satmasjid Road', bn: 'সাতমসজিদ রোড', aliases: ['satmosjid road'] },
  { key: 'kalabagan', en: 'Kalabagan', bn: 'কলাবাগান', aliases: ['kolabagan'] },
  { key: 'jigatola', en: 'Jigatola', bn: 'জিগাতলা', aliases: ['zhigatola', 'zigatola'] },
  { key: 'hazaribagh', en: 'Hazaribagh', bn: 'হাজারীবাগ', aliases: ['hajaribag', 'hazaribag'] },
  { key: 'kamrangirchar', en: 'Kamrangirchar', bn: 'কামরাঙ্গীরচর' },
  { key: 'shankar', en: 'Shankar', bn: 'শংকর', aliases: ['shonkor'] },
  { key: 'science lab', en: 'Science Lab', bn: 'সায়েন্স ল্যাব', aliases: ['sciencelab', 'সাইন্স ল্যাব'] },
  { key: 'city college', en: 'Dhaka City College', bn: 'ঢাকা সিটি কলেজ' },
  { key: 'bata signal', en: 'Bata Signal', bn: 'বাটা সিগন্যাল' },
  { key: 'elephant road', en: 'Elephant Road', bn: 'এলিফ্যান্ট রোড' },
  { key: 'hatirpool', en: 'Hatirpool', bn: 'হাতিরপুল', aliases: ['hatirpul'] },
  { key: 'katabon', en: 'Katabon', bn: 'কাঁটাবন', aliases: ['kataban'] },
  { key: 'new market', en: 'New Market', bn: 'নিউ মার্কেট', aliases: ['newmarket'] },
  { key: 'nilkhet', en: 'Nilkhet', bn: 'নীলক্ষেত', aliases: ['nilket'] },
  { key: 'azimpur', en: 'Azimpur', bn: 'আজিমপুর', aliases: ['ajimpur'] },

  // Central Corridor
  { key: 'bijoy sarani', en: 'Bijoy Sarani', bn: 'বিজয় সরণি', aliases: ['bijoysarani', 'bijoy soroni'] },
  { key: 'sangsad bhaban', en: 'Sangsad Bhaban', bn: 'সংসদ ভবন', aliases: ['parliament', 'সংসদ'] },
  { key: 'manik mia avenue', en: 'Manik Mia Avenue', bn: 'মানিক মিয়া অ্যাভিনিউ' },
  { key: 'khamar bari', en: 'Khamar Bari', bn: 'খামারবাড়ি', aliases: ['khamarbari'] },
  { key: 'indira road', en: 'Indira Road', bn: 'ইন্দিরা রোড' },
  { key: 'raja bazar', en: 'Raja Bazar', bn: 'রাজাবাজার', aliases: ['rajabazar'] },
  { key: 'farmgate', en: 'Farmgate', bn: 'ফার্মগেট', aliases: ['farmgat', 'farmget', 'ফার্মগেইট'] },
  { key: 'panthapath', en: 'Panthapath', bn: 'পান্থপথ', aliases: ['pantapath'] },
  { key: 'green road', en: 'Green Road', bn: 'গ্রিন রোড', aliases: ['greenroad'] },
  { key: 'kawran bazar', en: 'Kawran Bazar', bn: 'কারওয়ান বাজার', aliases: ['karwan bazar', 'kaoran bazar', 'kawranbazar'] },
  { key: 'karwan bazar metro', en: 'Karwan Bazar Metro Station', bn: 'কারওয়ান বাজার মেট্রো স্টেশন', catBn: 'মেট্রো স্টেশন', catEn: 'Metro' },
  { key: 'bangla motor', en: 'Bangla Motor', bn: 'বাংলামোটর', aliases: ['banglamotor', 'বাংলা মোটর'] },
  { key: 'paribagh', en: 'Paribagh', bn: 'পরীবাগ', aliases: ['paribag'] },
  { key: 'eskaton', en: 'Eskaton', bn: 'ইস্কাটন', aliases: ['iskaton'] },
  { key: 'shahbag', en: 'Shahbag', bn: 'শাহবাগ', aliases: ['shahbagh', 'shabagh', 'shabag', 'sahbag'] },
  { key: 'shahbag metro', en: 'Shahbag Metro Station', bn: 'শাহবাগ মেট্রো স্টেশন', catBn: 'মেট্রো স্টেশন', catEn: 'Metro' },
  { key: 'national museum', en: 'National Museum', bn: 'জাতীয় জাদুঘর' },
  { key: 'suhrawardy udyan', en: 'Suhrawardy Udyan', bn: 'সোহরাওয়ার্দী উদ্যান' },
  { key: 'ramna', en: 'Ramna Park', bn: 'রমনা পার্ক' },
  { key: 'tsc', en: 'TSC', bn: 'টিএসসি (ঢাকা বিশ্ববিদ্যালয়)', aliases: ['tsc du', 'টিএসসি'] },
  { key: 'dhaka university metro', en: 'Dhaka University Metro Station', bn: 'ঢাকা বিশ্ববিদ্যালয় মেট্রো স্টেশন', catBn: 'মেট্রো স্টেশন', catEn: 'Metro' },
  { key: 'matsya bhaban', en: 'Matsya Bhaban', bn: 'মৎস্য ভবন' },
  { key: 'high court', en: 'High Court', bn: 'হাইকোর্ট', aliases: ['highcourt'] },
  { key: 'press club', en: 'Press Club', bn: 'প্রেস ক্লাব', aliases: ['pressclub'] },
  { key: 'bangladesh secretariat', en: 'Bangladesh Secretariat Metro', bn: 'বাংলাদেশ সচিবালয় মেট্রো', catBn: 'মেট্রো স্টেশন', catEn: 'Metro', aliases: ['secretariat', 'সচিবালয়'] },
  { key: 'segunbagicha', en: 'Segunbagicha', bn: 'সেগুনবাগিচা' },
  { key: 'bijoynagar', en: 'Bijoynagar', bn: 'বিজয়নগর' },
  { key: 'paltan', en: 'Paltan', bn: 'পল্টন', aliases: ['polton', 'purana paltan'] },
  { key: 'naya paltan', en: 'Naya Paltan', bn: 'নয়াপল্টন', aliases: ['nayapaltan'] },
  { key: 'gpo', en: 'GPO', bn: 'জিপিও' },
  { key: 'gulistan', en: 'Gulistan', bn: 'গুলিস্তান', aliases: ['gulisthan', 'golistan', 'zero point', 'জিরো পয়েন্ট'] },
  { key: 'fulbaria', en: 'Fulbaria', bn: 'ফুলবাড়িয়া' },
  { key: 'fakirapool', en: 'Fakirapool', bn: 'ফকিরাপুল', aliases: ['fakirapul'] },
  { key: 'arambagh', en: 'Arambagh', bn: 'আরামবাগ', aliases: ['arambag'] },
  { key: 'dilkusha', en: 'Dilkusha', bn: 'দিলকুশা' },
  { key: 'motijheel', en: 'Motijheel', bn: 'মতিঝিল', aliases: ['motijhil', 'motijel', 'motijeel', 'shapla chattar', 'শাপলা চত্বর'] },
  { key: 'motijheel metro', en: 'Motijheel Metro Station', bn: 'মতিঝিল মেট্রো স্টেশন', catBn: 'মেট্রো স্টেশন', catEn: 'Metro' },
  { key: 'kamalapur', en: 'Kamalapur Railway Station', bn: 'কমলাপুর রেলস্টেশন', aliases: ['komolapur', 'kamlapur'] },
  { key: 'kakrail', en: 'Kakrail', bn: 'কাকরাইল' },
  { key: 'bailey road', en: 'Bailey Road', bn: 'বেইলি রোড', aliases: ['baily road'] },
  { key: 'siddheshwari', en: 'Siddheshwari', bn: 'সিদ্ধেশ্বরী', aliases: ['siddeswari'] },
  { key: 'shantinagar', en: 'Shantinagar', bn: 'শান্তিনগর', aliases: ['santinagar'] },
  { key: 'rajarbagh', en: 'Rajarbagh', bn: 'রাজারবাগ', aliases: ['rajarbag'] },
  { key: 'shajahanpur', en: 'Shajahanpur', bn: 'শাজাহানপুর', aliases: ['shahjahanpur'] },
  { key: 'chankharpul', en: 'Chankharpul', bn: 'চাঁনখারপুল', aliases: ['chankarpul'] },

  // Tejgaon - Mohakhali - Banani - Uttara - Tongi - Gazipur
  { key: 'tejgaon', en: 'Tejgaon', bn: 'তেজগাঁও', aliases: ['tezgaon'] },
  { key: 'satrasta', en: 'Satrasta', bn: 'সাতরাস্তা' },
  { key: 'nabisco', en: 'Nabisco', bn: 'নাবিস্কো' },
  { key: 'tibet', en: 'Tibet', bn: 'তিব্বত' },
  { key: 'hatirjheel', en: 'Hatirjheel', bn: 'হাতিরঝিল', aliases: ['hatirjhil'] },
  { key: 'jahangir gate', en: 'Jahangir Gate', bn: 'জাহাঙ্গীর গেট', aliases: ['jahangirgate'] },
  { key: 'mohakhali', en: 'Mohakhali', bn: 'মহাখালী', aliases: ['mohakhli', 'mohakali'] },
  { key: 'mohakhali dohs', en: 'Mohakhali DOHS', bn: 'মহাখালী ডিওএইচএস' },
  { key: 'chairman bari', en: 'Chairman Bari', bn: 'চেয়ারম্যান বাড়ি' },
  { key: 'banani', en: 'Banani', bn: 'বনানী', aliases: ['bonani'] },
  { key: 'banani 11', en: 'Banani Road 11', bn: 'বনানী রোড ১১' },
  { key: 'banani dohs', en: 'Banani DOHS', bn: 'বনানী ডিওএইচএস' },
  { key: 'kakali', en: 'Kakali', bn: 'কাকলী', aliases: ['kakoli'] },
  { key: 'staff road', en: 'Staff Road', bn: 'স্টাফ রোড' },
  { key: 'mes', en: 'MES', bn: 'এমইএস' },
  { key: 'kuril bishwa road', en: 'Kuril Bishwa Road', bn: 'কুড়িল বিশ্বরোড', aliases: ['kuril', 'bishwaroad', 'কুড়িল'] },
  { key: 'khilkhet', en: 'Khilkhet', bn: 'খিলক্ষেত', aliases: ['kilkhet'] },
  { key: 'nikunja', en: 'Nikunja', bn: 'নিকুঞ্জ', aliases: ['nikunjo'] },
  { key: 'airport', en: 'Airport Dhaka', bn: 'বিমানবন্দর (এয়ারপোর্ট)', aliases: ['এয়ারপোর্ট', 'hazrat shahjalal', 'hsia', 'bimanbondor'] },
  { key: 'uttara north', en: 'Uttara North Metro Station', bn: 'উত্তরা উত্তর মেট্রো স্টেশন', catBn: 'মেট্রো স্টেশন', catEn: 'Metro', aliases: ['diabari metro'] },
  { key: 'diabari', en: 'Diabari', bn: 'দিয়াবাড়ি' },
  { key: 'uttara center', en: 'Uttara Center Metro Station', bn: 'উত্তরা সেন্টার মেট্রো স্টেশন', catBn: 'মেট্রো স্টেশন', catEn: 'Metro' },
  { key: 'uttara south', en: 'Uttara South Metro Station', bn: 'উত্তরা দক্ষিণ মেট্রো স্টেশন', catBn: 'মেট্রো স্টেশন', catEn: 'Metro' },
  { key: 'uttara', en: 'Uttara', bn: 'উত্তরা', aliases: ['uttra', 'utora', 'uttora'] },
  { key: 'uttara sector 3', en: 'Uttara Sector 3', bn: 'উত্তরা সেক্টর ৩' },
  { key: 'uttara sector 4', en: 'Uttara Sector 4', bn: 'উত্তরা সেক্টর ৪' },
  { key: 'uttara sector 6', en: 'Uttara Sector 6', bn: 'উত্তরা সেক্টর ৬' },
  { key: 'uttara sector 7', en: 'Uttara Sector 7', bn: 'উত্তরা সেক্টর ৭' },
  { key: 'uttara sector 9', en: 'Uttara Sector 9', bn: 'উত্তরা সেক্টর ৯' },
  { key: 'uttara sector 10', en: 'Uttara Sector 10', bn: 'উত্তরা সেক্টর ১০' },
  { key: 'uttara sector 11', en: 'Uttara Sector 11', bn: 'উত্তরা সেক্টর ১১' },
  { key: 'uttara sector 12', en: 'Uttara Sector 12', bn: 'উত্তরা সেক্টর ১২' },
  { key: 'uttara sector 13', en: 'Uttara Sector 13', bn: 'উত্তরা সেক্টর ১৩' },
  { key: 'uttara sector 14', en: 'Uttara Sector 14', bn: 'উত্তরা সেক্টর ১৪' },
  { key: 'jashimuddin (uttara)', en: 'Jashimuddin', bn: 'জসিমউদ্দিন (উত্তরা)', aliases: ['jasimuddin', 'josimuddin'] },
  { key: 'rajlakshmi', en: 'Rajlakshmi', bn: 'রাজলক্ষ্মী (উত্তরা)', aliases: ['rajlokkhi', 'rajlaxmi'] },
  { key: 'azampur', en: 'Azampur', bn: 'আজমপুর (উত্তরা)', aliases: ['ajompur'] },
  { key: 'house building', en: 'House Building', bn: 'হাউজ বিল্ডিং (উত্তরা)', aliases: ['housebuilding', 'হাউস বিল্ডিং'] },
  { key: 'abdullahpur', en: 'Abdullahpur', bn: 'আব্দুল্লাহপুর', aliases: ['abdulapur', 'abdullapur', 'আবদুল্লাহপুর'] },
  { key: 'tongi', en: 'Tongi', bn: 'টঙ্গী' },
  { key: 'ashulia', en: 'Ashulia', bn: 'আশুলিয়া', aliases: ['asulia'] },
  { key: 'board bazar', en: 'Board Bazar', bn: 'বোর্ড বাজার', aliases: ['boardbazar'] },
  { key: 'gazipur chowrasta', en: 'Gazipur Chowrasta', bn: 'গাজীপুর চৌরাস্তা', aliases: ['gazipur', 'gajipur'] },

  // Gulshan - Baridhara - Bashundhara - Badda - Rampura - Khilgaon
  { key: 'gulshan 1', en: 'Gulshan 1', bn: 'গুলশান ১', aliases: ['gulsan 1', 'gulshn 1'] },
  { key: 'gulshan 2', en: 'Gulshan 2', bn: 'গুলশান ২', aliases: ['gulsan 2', 'gulshn 2'] },
  { key: 'niketan', en: 'Niketan', bn: 'নিকেতন', aliases: ['niketon'] },
  { key: 'baridhara', en: 'Baridhara', bn: 'বারিধারা', aliases: ['baridara'] },
  { key: 'baridhara dohs', en: 'Baridhara DOHS', bn: 'বারিধারা ডিওএইচএস' },
  { key: '300 feet', en: '300 Feet Road', bn: '৩০০ ফিট রোড (পূর্বাচল)', aliases: ['300ft'] },
  { key: 'purbachal', en: 'Purbachal', bn: 'পূর্বাচল' },
  { key: 'jamuna future park', en: 'Jamuna Future Park', bn: 'যমুনা ফিউচার পার্ক', aliases: ['jfp'] },
  { key: 'bashundhara', en: 'Bashundhara R/A', bn: 'বসুন্ধরা আবাসিক', aliases: ['bosundhora', 'bashundora', 'basundhara', 'bashundhara'] },
  { key: 'notun bazar', en: 'Notun Bazar', bn: 'নতুন বাজার', aliases: ['natun bazar', 'notunbazar'] },
  { key: 'nadda', en: 'Nadda', bn: 'নদ্দা' },
  { key: 'bashtola', en: 'Bashtola', bn: 'বাঁশতলা' },
  { key: 'shahjadpur', en: 'Shahjadpur', bn: 'শাহজাদপুর', aliases: ['sajadpur'] },
  { key: 'uttar badda', en: 'Uttar Badda', bn: 'উত্তর বাড্ডা' },
  { key: 'badda', en: 'Badda', bn: 'বাড্ডা' },
  { key: 'madhya badda', en: 'Madhya Badda', bn: 'মধ্য বাড্ডা' },
  { key: 'merul', en: 'Merul Badda', bn: 'মেরুল বাড্ডা' },
  { key: 'aftabnagar', en: 'Aftabnagar', bn: 'আফতাবনগর', aliases: ['aftabnogor'] },
  { key: 'rampura bridge', en: 'Rampura Bridge', bn: 'রামপুরা ব্রিজ', aliases: ['rampura', 'রামপুরা'] },
  { key: 'banasree', en: 'Banasree', bn: 'বনশ্রী', aliases: ['banasri', 'bonosree', 'bonosri'] },
  { key: 'malibagh', en: 'Malibagh', bn: 'মালিবাগ', aliases: ['malibag'] },
  { key: 'mouchak', en: 'Mouchak', bn: 'মৌচাক', aliases: ['mouchok'] },
  { key: 'moghbazar', en: 'Moghbazar', bn: 'মগবাজার', aliases: ['mogbazar', 'mogbajar'] },
  { key: 'khilgaon', en: 'Khilgaon', bn: 'খিলগাঁও', aliases: ['khilgoan', 'kilgaon'] },
  { key: 'goran', en: 'Goran', bn: 'গোরান' },
  { key: 'sipahibagh', en: 'Sipahibagh', bn: 'সিপাহীবাগ' },
  { key: 'bashabo', en: 'Bashabo', bn: 'বাসাবো', aliases: ['basabo'] },
  { key: 'mugda', en: 'Mugda', bn: 'মুগদা' },
  { key: 'gopibagh', en: 'Gopibagh', bn: 'গোপীবাগ', aliases: ['gopibag'] },
  { key: 'maniknagar', en: 'Maniknagar', bn: 'মানিকনগর' },

  // Old Dhaka - Sayedabad - Jatrabari - Demra - Narayanganj
  { key: 'sayedabad', en: 'Sayedabad', bn: 'সায়েদাবাদ', aliases: ['syedabad', 'saidabad', 'saydabad', 'saeedabad', 'সায়েদাবাদ'] },
  { key: 'jatrabari', en: 'Jatrabari', bn: 'যাত্রাবাড়ী', aliases: ['jatabari', 'jatrabry', 'jatrbari', 'যাত্রাবাড়ি', 'যাত্রাবাড়ি'] },
  { key: 'shonir akhra', en: 'Shanir Akhra', bn: 'শনির আখড়া', aliases: ['shanir akhra', 'shonir akra', 'sanir akhra'] },
  { key: 'rayerbag', en: 'Rayerbag', bn: 'রায়েরবাগ' },
  { key: 'matuail', en: 'Matuail', bn: 'মাতুয়াইল' },
  { key: 'sign board', en: 'Signboard', bn: 'সাইনবোর্ড', aliases: ['signboard'] },
  { key: 'chittagong road', en: 'Chittagong Road', bn: 'চিটাগাং রোড', aliases: ['ctg road'] },
  { key: 'kanchpur', en: 'Kanchpur', bn: 'কাঁচপুর', aliases: ['kachpur'] },
  { key: 'demra', en: 'Demra', bn: 'ডেমরা' },
  { key: 'staff quarter', en: 'Staff Quarter', bn: 'স্টাফ কোয়ার্টার (ডেমরা)' },
  { key: 'postogola', en: 'Postogola', bn: 'পোস্তগোলা', aliases: ['postgola'] },
  { key: 'jurain', en: 'Jurain', bn: 'জুরাইন' },
  { key: 'dholairpar', en: 'Dholairpar', bn: 'ধোলাইপাড়' },
  { key: 'lalbagh', en: 'Lalbagh', bn: 'লালবাগ', aliases: ['lalbag'] },
  { key: 'lalbagh fort', en: 'Lalbagh Fort', bn: 'লালবাগ কেল্লা', aliases: ['lalbagh kella'] },
  { key: 'chawkbazar', en: 'Chawkbazar', bn: 'চকবাজার', aliases: ['chokbazar'] },
  { key: 'bakshibazar', en: 'Bakshibazar', bn: 'বকশীবাজার' },
  { key: 'nawabpur', en: 'Nawabpur', bn: 'নবাবপুর' },
  { key: 'wari', en: 'Wari', bn: 'ওয়ারী' },
  { key: 'tikatuli', en: 'Tikatuli', bn: 'টিকাটুলী' },
  { key: 'gendaria', en: 'Gendaria', bn: 'গেন্ডারিয়া' },
  { key: 'sutrapur', en: 'Sutrapur', bn: 'সূত্রাপুর' },
  { key: 'laxmibazar', en: 'Laxmibazar', bn: 'লক্ষ্মীবাজার' },
  { key: 'shankhari bazar', en: 'Shankhari Bazar', bn: 'শাঁখারী বাজার' },
  { key: 'dholaikhal', en: 'Dholaikhal', bn: 'ধোলাইখাল' },
  { key: 'sadarghat', en: 'Sadarghat', bn: 'সদরঘাট', aliases: ['sodorghat', 'sadargat', 'sodorgat'] },
  { key: 'ahsan manzil', en: 'Ahsan Manzil', bn: 'আহসান মঞ্জিল' },
  { key: 'naya bazar', en: 'Naya Bazar', bn: 'নয়াবাজার' },
  { key: 'babubazar', en: 'Babubazar', bn: 'বাবুবাজার' },
  { key: 'ray saheb bazar', en: 'Ray Saheb Bazar', bn: 'রায়সাহেব বাজার' },
  { key: 'keraniganj', en: 'Keraniganj', bn: 'কেরানীগঞ্জ', aliases: ['keranigonj'] },
  { key: 'zinzira', en: 'Zinzira', bn: 'জিঞ্জিরা', aliases: ['jinjira'] },
  { key: 'fatullah', en: 'Fatullah', bn: 'ফতুল্লা' },
  { key: 'chashara', en: 'Chashara', bn: 'চাষাঢ়া (নারায়ণগঞ্জ)' },
  { key: 'narayanganj', en: 'Narayanganj', bn: 'নারায়ণগঞ্জ', aliases: ['narayongonj'] },

  // Major Universities & Colleges
  { key: 'buet', en: 'BUET', bn: 'বুয়েট', catBn: 'বিশ্ববিদ্যালয়', catEn: 'University' },
  { key: 'dhaka university', en: 'Dhaka University', bn: 'ঢাকা বিশ্ববিদ্যালয়', catBn: 'বিশ্ববিদ্যালয়', catEn: 'University', aliases: ['ঢাবি'] },
  { key: 'nsu', en: 'North South University', bn: 'নর্থ সাউথ ইউনিভার্সিটি', catBn: 'বিশ্ববিদ্যালয়', catEn: 'University', aliases: ['nsu'] },
  { key: 'iub', en: 'Independent University Bangladesh', bn: 'ইন্ডিপেন্ডেন্ট ইউনিভার্সিটি', catBn: 'বিশ্ববিদ্যালয়', catEn: 'University', aliases: ['iub'] },
  { key: 'aiub', en: 'AIUB', bn: 'এআইইউবি', catBn: 'বিশ্ববিদ্যালয়', catEn: 'University' },
  { key: 'brac university', en: 'BRAC University', bn: 'ব্র্যাক ইউনিভার্সিটি', catBn: 'বিশ্ববিদ্যালয়', catEn: 'University', aliases: ['bracu'] },
  { key: 'ewu', en: 'East West University', bn: 'ইস্ট ওয়েস্ট ইউনিভার্সিটি', catBn: 'বিশ্ববিদ্যালয়', catEn: 'University', aliases: ['ewu'] },
  { key: 'uiu', en: 'United International University', bn: 'ইউআইইউ', catBn: 'বিশ্ববিদ্যালয়', catEn: 'University', aliases: ['uiu'] },
  { key: 'aust', en: 'Ahsanullah University', bn: 'আহসানউল্লাহ ইউনিভার্সিটি', catBn: 'বিশ্ববিদ্যালয়', catEn: 'University', aliases: ['aust'] },
  { key: 'uap', en: 'University of Asia Pacific', bn: 'ইউনিভার্সিটি অব এশিয়া প্যাসিফিক', catBn: 'বিশ্ববিদ্যালয়', catEn: 'University', aliases: ['uap'] },
  { key: 'jagannath university', en: 'Jagannath University', bn: 'জগন্নাথ বিশ্ববিদ্যালয়', catBn: 'বিশ্ববিদ্যালয়', catEn: 'University', aliases: ['jnu'] },
  { key: 'jahangirnagar university', en: 'Jahangirnagar University', bn: 'জাহাঙ্গীরনগর বিশ্ববিদ্যালয়', catBn: 'বিশ্ববিদ্যালয়', catEn: 'University', aliases: ['জাবি'] },
  { key: 'dhaka college', en: 'Dhaka College', bn: 'ঢাকা কলেজ', catBn: 'কলেজ', catEn: 'College' },
  { key: 'eden college', en: 'Eden Mohila College', bn: 'ইডেন মহিলা কলেজ', catBn: 'কলেজ', catEn: 'College' },
  { key: 'notre dame college', en: 'Notre Dame College', bn: 'নটর ডেম কলেজ', catBn: 'কলেজ', catEn: 'College', aliases: ['ndc'] },
  { key: 'viqarunnisa', en: 'Viqarunnisa Noon School', bn: 'ভিকারুননিসা নূন স্কুল', catBn: 'স্কুল/কলেজ', catEn: 'School', aliases: ['vnsc'] },
  { key: 'rajuk uttara model college', en: 'Rajuk Uttara Model College', bn: 'রাজউক উত্তরা মডেল কলেজ', catBn: 'কলেজ', catEn: 'College', aliases: ['rajuk college'] },
  { key: 'titumir college', en: 'Govt Titumir College', bn: 'সরকারি তিতুমীর কলেজ', catBn: 'কলেজ', catEn: 'College', aliases: ['titumir college'] },
  { key: 'bangla college', en: 'Govt Bangla College', bn: 'সরকারি বাংলা কলেজ', catBn: 'কলেজ', catEn: 'College' },

  // Major Hospitals (specific full names only — never generic words!)
  { key: 'dhaka medical', en: 'Dhaka Medical College Hospital', bn: 'ঢাকা মেডিকেল কলেজ হাসপাতাল', catBn: 'হাসপাতাল', catEn: 'Hospital', aliases: ['dmch', 'ঢামেক'] },
  { key: 'bsmmu', en: 'BSMMU PG Hospital', bn: 'পিজি হাসপাতাল (BSMMU)', catBn: 'হাসপাতাল', catEn: 'Hospital', aliases: ['pg hospital', 'bsmmu'] },
  { key: 'square hospital', en: 'Square Hospital', bn: 'স্কয়ার হাসপাতাল', catBn: 'হাসপাতাল', catEn: 'Hospital' },
  { key: 'evercare hospital', en: 'Evercare Hospital', bn: 'এভারকেয়ার হাসপাতাল', catBn: 'হাসপাতাল', catEn: 'Hospital', aliases: ['apollo hospital'] },
  { key: 'united hospital', en: 'United Hospital', bn: 'ইউনাইটেড হাসপাতাল', catBn: 'হাসপাতাল', catEn: 'Hospital' },
  { key: 'labaid', en: 'Labaid Hospital', bn: 'ল্যাবএইড হাসপাতাল', catBn: 'হাসপাতাল', catEn: 'Hospital', aliases: ['lab aid'] },
  { key: 'birdem', en: 'BIRDEM General Hospital', bn: 'বারডেম হাসপাতাল', catBn: 'হাসপাতাল', catEn: 'Hospital', aliases: ['birdem', 'bardem'] },
  { key: 'ibn sina', en: 'Ibn Sina Hospital', bn: 'ইবনে সিনা হাসপাতাল', catBn: 'হাসপাতাল', catEn: 'Hospital', aliases: ['ibne sina'] },
  { key: 'cmh', en: 'CMH Dhaka', bn: 'সিএমএইচ ঢাকা', catBn: 'হাসপাতাল', catEn: 'Hospital' },
  { key: 'kurmitola hospital', en: 'Kurmitola General Hospital', bn: 'কুর্মিটোলা জেনারেল হাসপাতাল', catBn: 'হাসপাতাল', catEn: 'Hospital' },
  { key: 'popular diagnostic', en: 'Popular Diagnostic Centre', bn: 'পপুলার ডায়াগনস্টিক', catBn: 'হাসপাতাল', catEn: 'Hospital' },

  // Major Malls
  { key: 'bashundhara city', en: 'Bashundhara City Shopping Mall', bn: 'বসুন্ধরা সিটি শপিং মল', catBn: 'শপিং মল', catEn: 'Mall', aliases: ['bashundhara city'] },
  { key: 'shimanto shambhar', en: 'Shimanto Shambhar', bn: 'সীমান্ত সম্ভার', catBn: 'শপিং মল', catEn: 'Mall', aliases: ['rifles square'] },
  { key: 'rapa plaza', en: 'Rapa Plaza', bn: 'রাপা প্লাজা', catBn: 'শপিং মল', catEn: 'Mall' },
  { key: 'tokyo square', en: 'Tokyo Square', bn: 'টোকিও স্কয়ার', catBn: 'শপিং মল', catEn: 'Mall' },
  { key: 'police plaza', en: 'Police Plaza Concord', bn: 'পুলিশ প্লাজা', catBn: 'শপিং মল', catEn: 'Mall', aliases: ['police plaza'] },
];

/** Clean normalization: NFC, lowercase, nukta unification, Bangla digits -> ASCII digits. */
function normalizeQuery(raw: string): string {
  const bnDigits = '০১২৩৪৫৬৭৮৯';
  return raw
    .normalize('NFC')
    .toLowerCase()
    .replace(/\u09dc/g, '\u09a1\u09bc')
    .replace(/\u09dd/g, '\u09a2\u09bc')
    .replace(/\u09df/g, '\u09af\u09bc')
    .replace(/[০-৯]/g, (ch) => String(bnDigits.indexOf(ch)))
    .replace(/[,./()\-–—_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Strips parenthetical labels like "(উত্তরা)" or "(MRT-6)" before sending fallback OSM queries. */
function stripParens(s: string): string {
  return s.replace(/\s*\([^)]*\)/g, '').trim();
}

function isAsciiText(s: string): boolean {
  return /^[\x00-\x7F]+$/.test(s);
}

/**
 * Gentle ASCII Banglish phonetic key (used ONLY for Latin/English words so Bengali
 * characters are NEVER mangled into false collisions!).
 */
function asciiPhoneticKey(raw: string): string {
  const n = normalizeQuery(raw);
  if (!n || !isAsciiText(n)) return '';
  return n
    .replace(/sh/g, 's')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/ph/g, 'f')
    .replace(/bh/g, 'b')
    .replace(/dh/g, 'd')
    .replace(/th/g, 't')
    .replace(/zh/g, 'j')
    .replace(/z/g, 'j')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/ou/g, 'u')
    .replace(/au/g, 'o')
    .replace(/aa/g, 'a')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/h$/g, '')
    .replace(/\s+/g, '');
}

/** Inserts space between letters and digits so "mirpur10" / "মিরপুর১০" queries OSM cleanly. */
function splitJoinedDigits(q: string): string {
  return q
    .replace(/([^\d\s])(\d)/g, '$1 $2')
    .replace(/(\d)([^\d\s])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

function compactStr(s: string): string {
  return normalizeQuery(s).replace(/\s+/g, '');
}

/** Tight bounded Damerau-Levenshtein distance (catches single typos & swapped adjacent letters). */
function editDistance(a: string, b: string, maxDist: number): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > maxDist) return maxDist + 1;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }
  return dp[m][n];
}

function getStrictFuzzyScore(queryNorm: string, candidateRaw: string): number {
  const qCompact = compactStr(queryNorm);
  const cNorm = normalizeQuery(candidateRaw);
  const cCompact = cNorm.replace(/\s+/g, '');
  if (!qCompact || !cCompact) return 0;

  // 1) Exact match
  if (cCompact === qCompact) return 100;
  // 2) Prefix match
  if (cCompact.startsWith(qCompact) || cNorm.startsWith(queryNorm)) return 92;
  // 3) Substring contains match (whole query inside candidate)
  if (cNorm.includes(queryNorm) || (qCompact.length >= 3 && cCompact.includes(qCompact))) return 80;

  // Strict digit guard so "mirpur10" NEVER matches "mirpur12"!
  const qDigits = qCompact.replace(/\D+/g, '');
  const cDigits = cCompact.replace(/\D+/g, '');
  if (qDigits !== cDigits && (qDigits || cDigits)) {
    // Allow "mirpur" to match "mirpur 10", but block "mirpur 10" matching "mirpur 12"
    if (qDigits) return 0;
  }

  // 4) Strict ASCII Banglish phonetic exact match (e.g. "bosundhora" vs "bashundhara", "shabagh" vs "shahbag")
  if (isAsciiText(queryNorm) && isAsciiText(cNorm)) {
    const qPhon = asciiPhoneticKey(queryNorm);
    const cPhon = asciiPhoneticKey(cNorm);
    if (qPhon.length >= 4 && cPhon.length >= 4) {
      if (cPhon === qPhon) return 84;
      if (cPhon.startsWith(qPhon)) return 76;
      const pMax = qPhon.length >= 7 ? 2 : 1;
      if (editDistance(qPhon, cPhon, pMax) <= pMax) return 68;
    }
  }

  // 5) Tight Damerau-Levenshtein typo tolerance on single-word queries or full phrase
  // NEVER use maxDist >= 3 (that caused garbage unrelated matches!).
  const qWords = queryNorm.split(' ').filter(Boolean);
  const cWords = cNorm.split(' ').filter(Boolean);

  if (qWords.length === 1 && qCompact.length >= 4) {
    const maxDist = isAsciiText(qCompact)
      ? qCompact.length >= 7
        ? 2
        : 1
      : qCompact.length >= 6
        ? 1
        : 0;
    if (maxDist > 0) {
      if (editDistance(qCompact, cCompact, maxDist) <= maxDist) return 66;
      for (const cw of cWords) {
        if (cw.length >= 4 && editDistance(qCompact, cw, maxDist) <= maxDist) return 62;
      }
    }
  } else if (qWords.length >= 2) {
    // ALL query words must match (NO 1-of-2 partial matches that cause random noise!)
    const allMatch = qWords.every((qw) => {
      if (/^\d+$/.test(qw)) return cWords.includes(qw);
      const qwPhon = isAsciiText(qw) ? asciiPhoneticKey(qw) : '';
      return cWords.some((cw) => {
        if (cw === qw || cw.startsWith(qw)) return true;
        if (qw.length >= 4 && isAsciiText(qw) && isAsciiText(cw)) {
          if (editDistance(qw, cw, 1) <= 1) return true;
          if (qwPhon.length >= 4 && asciiPhoneticKey(cw) === qwPhon) return true;
        }
        return false;
      });
    });
    if (allMatch) return 78;
  }

  return 0;
}

function getCategoryLabel(
  osmKey: string | undefined,
  osmValue: string | undefined,
  lang: Language,
  nameHint = ''
): string | undefined {
  const key = (osmKey ?? '').toLowerCase();
  const val = (osmValue ?? '').toLowerCase();
  const n = nameHint.toLowerCase();

  // Detect Dhaka institutional names even when OSM uses generic tags
  if (/madrasa|madrasah|madrasha|মাদ্রাসা|মাদরাসা|দাখিল|কামিল|আলিম|হাফিজিয়া|কওমি|ফাজিল/.test(n)) {
    return lang === 'bn' ? 'মাদ্রাসা' : 'Madrasa';
  }
  if (/bazar|bazaar|কাঁচাবাজার|কাঁচা বাজার|বাজার/.test(n) && (key === 'amenity' || key === 'landuse' || key === 'place' || val === 'marketplace' || !key)) {
    return lang === 'bn' ? 'বাজার' : 'Bazar';
  }
  if (/(গোলচত্বর|চত্বর|মোড়|মোড়|চৌরাস্তা|\bmore\b|\bchattar\b|\bcircle\b|\broundabout\b)/.test(n) && (key === 'highway' || key === 'place' || key === 'junction' || !val)) {
    return lang === 'bn' ? 'মোড় / চত্বর' : 'Junction';
  }

  const map: Record<string, [string, string]> = {
    school: ['স্কুল', 'School'],
    college: ['কলেজ', 'College'],
    university: ['বিশ্ববিদ্যালয়', 'University'],
    kindergarten: ['কিন্ডারগার্টেন', 'Kindergarten'],
    educational_institution: ['শিক্ষাপ্রতিষ্ঠান', 'Education'],
    training: ['প্রশিক্ষণ কেন্দ্র', 'Training'],
    hospital: ['হাসপাতাল', 'Hospital'],
    clinic: ['ক্লিনিক', 'Clinic'],
    doctors: ['ডাক্তার', 'Clinic'],
    dentist: ['ডেন্টাল', 'Dental'],
    pharmacy: ['ফার্মেসি', 'Pharmacy'],
    bank: ['ব্যাংক', 'Bank'],
    atm: ['এটিএম', 'ATM'],
    government: ['সরকারি অফিস', 'Govt. office'],
    ngo: ['এনজিও অফিস', 'NGO'],
    company: ['অফিস', 'Office'],
    commercial: ['বাণিজ্যিক ভবন', 'Commercial'],
    townhall: ['ভবন', 'Civic'],
    courthouse: ['আদালত', 'Court'],
    police: ['থানা/পুলিশ', 'Police'],
    fire_station: ['ফায়ার স্টেশন', 'Fire station'],
    post_office: ['ডাকঘর', 'Post office'],
    embassy: ['দূতাবাস', 'Embassy'],
    restaurant: ['রেস্তোরাঁ', 'Restaurant'],
    cafe: ['ক্যাফে', 'Cafe'],
    fast_food: ['ফাস্ট ফুড', 'Fast food'],
    marketplace: ['বাজার / মার্কেট', 'Market / Bazar'],
    mall: ['মার্কেট / শপিং মল', 'Market / Mall'],
    supermarket: ['সুপারশপ', 'Supermarket'],
    department_store: ['মার্কেট / স্টোর', 'Store'],
    hotel: ['হোটেল', 'Hotel'],
    guest_house: ['গেস্ট হাউস', 'Guest house'],
    hostel: ['হোস্টেল', 'Hostel'],
    mosque: ['মসজিদ', 'Mosque'],
    place_of_worship: ['উপাসনালয়', 'Worship'],
    bus_stop: ['বাস স্টপ', 'Bus stop'],
    bus_station: ['বাস টার্মিনাল', 'Bus terminal'],
    station: ['স্টেশন', 'Station'],
    subway: ['মেট্রো স্টেশন', 'Metro'],
    railway: ['রেলস্টেশন', 'Railway'],
    park: ['পার্ক', 'Park'],
    playground: ['খেলার মাঠ', 'Playground'],
    stadium: ['স্টেডিয়াম', 'Stadium'],
    suburb: ['এলাকা', 'Area'],
    neighbourhood: ['মহল্লা', 'Neighbourhood'],
    quarter: ['এলাকা', 'Quarter'],
    residential: ['আবাসিক এলাকা', 'Residential'],
    living_street: ['সড়ক', 'Road'],
    primary: ['প্রধান সড়ক', 'Road'],
    secondary: ['সড়ক', 'Road'],
    tertiary: ['সড়ক', 'Road'],
    unclassified: ['সড়ক', 'Road'],
    junction: ['মোড় / চত্বর', 'Junction'],
    mini_roundabout: ['মোড় / চত্বর', 'Junction'],
    crossing: ['ক্রসিং / মোড়', 'Crossing'],
    fuel: ['ফুয়েল স্টেশন', 'Fuel'],
    cinema: ['সিনেমা হল', 'Cinema'],
    library: ['লাইব্রেরি', 'Library'],
    community_centre: ['কমিউনিটি সেন্টার', 'Community'],
  };

  const hit = map[val] ?? map[key];
  if (hit) return lang === 'bn' ? hit[0] : hit[1];
  if (key === 'office') return lang === 'bn' ? 'অফিস' : 'Office';
  if (key === 'shop') return lang === 'bn' ? 'দোকান' : 'Shop';
  if (key === 'highway') return lang === 'bn' ? 'সড়ক' : 'Road';
  if (key === 'building' && (val === 'office' || val === 'commercial')) {
    return lang === 'bn' ? 'ভবন / অফিস' : 'Building';
  }
  if (key === 'building' && /(bhaban|tower|center|centre|plaza|complex|ভবন|টাওয়ার|সেন্টার|প্লাজা|কমপ্লেক্স)/.test(n)) {
    return lang === 'bn' ? 'ভবন' : 'Building';
  }
  return undefined;
}

const SMALL_SHOP_VALUES = new Set([
  'atm',
  'cafe',
  'fast_food',
  'restaurant',
  'beauty',
  'hairdresser',
  'clothes',
  'mobile_phone',
  'bakery',
  'convenience',
  'laundry',
  'tailor',
  'car_repair',
  'electronics',
  'jewelry',
  'shoes',
  'gift',
  'books',
  'cosmetics',
  'optician',
  'stationery',
  'hardware',
  'bicycle',
  'furniture',
  'confectionery',
  'tea',
  'ice_cream',
  'pastry',
  'butcher',
  'greengrocer',
  'seafood',
  'newsagent',
  'kiosk',
  'copyshop',
  'dry_cleaning',
  'photo',
  'travel_agency',
  'estate_agent',
]);

/**
 * Prioritizes Dhaka schools, colleges, madrasas, markets, bazars, road junctions/more,
 * transit stops, areas, and important/medium buildings — pushing tiny retail shops down
 * unless the user explicitly searched for a shop/food/bank.
 */
function computePlacePriority(item: PlaceSuggestion, qNorm: string): number {
  const userWantsShop =
    /(shop|store|pharmacy|bank|atm|cafe|restaurant|hotel|bakery|salon|restora|দোকান|স্টোর|ফার্মেসি|ব্যাংক|রেস্তোরাঁ|রেস্টুরেন্ট|ক্যাফে|হোটেল|বেকারি)/.test(
      qNorm
    );

  const key = (item.osmKey ?? '').toLowerCase();
  const val = (item.osmValue ?? '').toLowerCase();
  const name = item.mainText.toLowerCase();

  if (item.source === 'local-stop') return 14;

  // 1) Educational institutions (school, college, madrasa, university)
  if (
    ['school', 'college', 'university', 'kindergarten', 'educational_institution'].includes(val) ||
    /(school|college|madrasa|madrasah|madrasha|university|institute|academy|স্কুল|কলেজ|মাদ্রাসা|মাদরাসা|বিশ্ববিদ্যালয়|বিদ্যালয়|দাখিল|কামিল|আলিম|ফাজিল|ইন্সটিটিউট)/.test(
      name
    )
  ) {
    return 14;
  }

  // 2) Markets, bazars & shopping complexes
  if (
    ['marketplace', 'mall', 'department_store'].includes(val) ||
    /(bazar|bazaar|market|plaza|complex|shopping|বাজার|মার্কেট|প্লাজা|কমপ্লেক্স|কাঁচাবাজার)/.test(name)
  ) {
    return 13;
  }

  // 3) Transit stops & road junctions / more / chattar
  if (
    ['bus_stop', 'bus_station', 'subway', 'station', 'railway', 'junction', 'mini_roundabout', 'crossing'].includes(val) ||
    key === 'junction' ||
    /(\bmore\b|\bmor\b|chattar|circle|square|signal|roundabout|crossing|stand|terminal|গোলচত্বর|চত্বর|মোড়|মোড়|চৌরাস্তা|সিগন্যাল|স্ট্যান্ড|টার্মিনাল|ক্রসিং)/.test(
      name
    )
  ) {
    return 12;
  }

  // 4) Areas / neighbourhoods / quarters
  if (['suburb', 'neighbourhood', 'quarter', 'city_district', 'residential', 'town', 'village', 'locality'].includes(val)) {
    return 10;
  }

  // 5) Important & medium buildings, hospitals, banks, offices, mosques, govt/civic, parks, stadiums
  if (
    [
      'hospital',
      'clinic',
      'bank',
      'mosque',
      'place_of_worship',
      'government',
      'townhall',
      'courthouse',
      'police',
      'fire_station',
      'post_office',
      'embassy',
      'library',
      'community_centre',
      'stadium',
      'park',
      'office',
      'commercial',
      'public',
      'civic',
      'company',
      'ngo',
    ].includes(val) ||
    key === 'office' ||
    (key === 'building' && !['house', 'shed', 'garage', 'roof'].includes(val)) ||
    /(hospital|medical|clinic|bank|masjid|mosque|bhaban|tower|center|centre|court|thana|office|ministry|হাসপাতাল|মেডিকেল|ক্লিনিক|ব্যাংক|মসজিদ|ভবন|টাওয়ার|সেন্টার|থানা|আদালত|অফিস|মন্ত্রণালয়)/.test(
      name
    )
  ) {
    return 9;
  }

  // 6) Tiny retail shops & cafes — push down unless user asked for them
  if (!userWantsShop) {
    if (key === 'shop' && !['mall', 'supermarket', 'department_store'].includes(val)) {
      return -16;
    }
    if (SMALL_SHOP_VALUES.has(val)) {
      return -14;
    }
  }

  return 0;
}

/**
 * Generates an alternate spelling/language institutional query ONLY used as a supplement
 * when the user's exact query returned fewer than 4 live OSM hits.
 */
function expandInstitutionQuery(query: string): string | null {
  const rules: Array<[RegExp, string]> = [
    [/মাদরাসা/g, 'মাদ্রাসা'],
    [/মাদ্রাসা/g, 'Madrasa'],
    [/\bmadrasha\b/gi, 'Madrasa'],
    [/\bmadrasah\b/gi, 'Madrasa'],
    [/\bmadrasa\b/gi, 'মাদ্রাসা'],
    [/কাঁচাবাজার|কাঁচা\s*বাজার/g, 'Bazar'],
    [/বাজার/g, 'Bazar'],
    [/\bbazaar\b/gi, 'Bazar'],
    [/\bbazar\b/gi, 'বাজার'],
    [/মার্কেট/g, 'Market'],
    [/\bmarket\b/gi, 'মার্কেট'],
    [/স্কুল/g, 'School'],
    [/\bschool\b/gi, 'স্কুল'],
    [/কলেজ/g, 'College'],
    [/\bcollege\b/gi, 'কলেজ'],
    [/মোড়|মোড়/g, 'More'],
    [/চত্বর/g, 'Chattar'],
    [/মসজিদ/g, 'Mosque'],
    [/হাসপাতাল/g, 'Hospital'],
    [/ব্যাংক/g, 'Bank'],
    [/\bbank\b/gi, 'ব্যাংক'],
    [/অফিস/g, 'Office'],
    [/\boffice\b/gi, 'অফিস'],
  ];

  for (const [pattern, replacement] of rules) {
    if (pattern.test(query)) {
      const next = query.replace(pattern, replacement).replace(/\s+/g, ' ').trim();
      if (next && next.toLowerCase() !== query.toLowerCase()) {
        return next;
      }
    }
  }
  return null;
}

function buildSpatialDedupeKey(name: string, lat: number, lng: number): string {
  const latBucket = Math.round(lat * 2500);
  const lngBucket = Math.round(lng * 2500);
  return `${compactStr(name)}|${latBucket}|${lngBucket}`;
}

function mergeUniqueSuggestions(
  localItems: PlaceSuggestion[],
  osmPhoton: PlaceSuggestion[],
  osmNom: PlaceSuggestion[],
  query = '',
  maxItems = 60
): PlaceSuggestion[] {
  const out: PlaceSuggestion[] = [];
  const seen = new Set<string>();
  const qNorm = normalizeQuery(query);

  const add = (item: PlaceSuggestion) => {
    const key = buildSpatialDedupeKey(item.mainText, item.lat, item.lng);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(item);
  };

  // Prefer live OSM exact hits alongside local hits — never drown real OSM results with weak local guesses!
  const osmAll = [...osmPhoton, ...osmNom];
  const hasStrongOsm = osmAll.some((o) => getStrictFuzzyScore(qNorm, o.mainText) >= 80);

  for (const item of localItems) {
    if (hasStrongOsm) {
      const s = getStrictFuzzyScore(qNorm, item.mainText);
      const secScore = item.secondaryText ? getStrictFuzzyScore(qNorm, item.secondaryText) : 0;
      if (Math.max(s, secScore) < 68) continue;
    }
    add(item);
  }
  for (const item of osmAll) add(item);

  if (qNorm.length >= 2) {
    const scoreItem = (item: PlaceSuggestion): number => {
      const mainS = getStrictFuzzyScore(qNorm, item.mainText);
      const secS = item.secondaryText ? getStrictFuzzyScore(qNorm, item.secondaryText) : 0;
      const base = Math.max(mainS, secS >= 78 ? secS - 18 : secS * 0.4);
      const priority = computePlacePriority(item, qNorm);
      // Keep exact shop matches visible if user typed the exact shop name,
      // otherwise strongly prioritize schools, colleges, madrasas, markets, bazars, junctions & buildings
      const priorityDelta =
        priority > 0 ? (base >= 50 ? priority : 0) : base >= 96 ? 0 : priority;
      const localBoost = item.source === 'local-stop' && base >= 78 && !hasStrongOsm ? 4 : 0;
      return base + priorityDelta + localBoost;
    };
    out.sort((a, b) => scoreItem(b) - scoreItem(a));
  }

  return out.slice(0, maxItems);
}

interface LocalMatchResult {
  items: PlaceSuggestion[];
  topCorrectedEn: string | null;
  topScore: number;
}

function matchLocalDhakaPlaces(
  query: string,
  fares: FaresConfig | null,
  lang: Language
): LocalMatchResult {
  const qNorm = normalizeQuery(query);
  if (qNorm.length < 2) return { items: [], topCorrectedEn: null, topScore: 0 };

  const scored: Array<{ item: PlaceSuggestion; score: number; enName: string }> = [];
  const seenKeys = new Set<string>();

  // 1) Metro Rail & fare-chart stops from active VMdata.json
  const checkStop = (stop: BusStop, badge: string) => {
    const key = buildSpatialDedupeKey(stop.name, stop.lat, stop.lng);
    if (seenKeys.has(key)) return;
    const best = Math.max(
      getStrictFuzzyScore(qNorm, stop.name),
      getStrictFuzzyScore(qNorm, stop.nameBn),
      ...(stop.aliases ?? []).map((a) => getStrictFuzzyScore(qNorm, a))
    );
    if (best >= 62) {
      seenKeys.add(key);
      const isMetro = badge.toUpperCase().includes('MRT');
      scored.push({
        score: best + (isMetro ? 3 : 1),
        enName: stop.name,
        item: {
          id: `stop-${stop.id}-${badge}`,
          mainText: lang === 'bn' ? stop.nameBn : stop.name,
          secondaryText: `${lang === 'bn' ? stop.name : stop.nameBn} · ${badge}`,
          categoryLabel: isMetro
            ? lang === 'bn'
              ? 'মেট্রো স্টেশন'
              : 'Metro'
            : lang === 'bn'
              ? 'বাস স্টপ'
              : 'Bus stop',
          lat: stop.lat,
          lng: stop.lng,
          source: 'local-stop',
        },
      });
    }
  };

  if (fares) {
    for (const metro of fares.metroRail ?? []) {
      for (const st of metro.stations) checkStop(st, metro.code);
    }
    for (const route of fares.busRoutes ?? []) {
      for (const st of route.stops) checkStop(st, route.code);
    }
  }

  // 2) Full Dhaka directory (strict typo tolerance, zero garbage hits)
  for (const place of DHAKA_PLACE_DIRECTORY) {
    const coords = DHAKA_STOP_COORDS[place.key];
    if (!coords) continue;
    const [lat, lng] = coords;
    const key = buildSpatialDedupeKey(place.en, lat, lng);
    if (seenKeys.has(key)) continue;

    const best = Math.max(
      getStrictFuzzyScore(qNorm, place.en),
      getStrictFuzzyScore(qNorm, place.bn),
      ...(place.aliases ?? []).map((a) => getStrictFuzzyScore(qNorm, a))
    );
    if (best >= 62) {
      seenKeys.add(key);
      scored.push({
        score: best,
        enName: stripParens(place.en),
        item: {
          id: `dir-${place.key}`,
          mainText: lang === 'bn' ? place.bn : place.en,
          secondaryText: `${lang === 'bn' ? place.en : place.bn} · ${lang === 'bn' ? 'ঢাকা' : 'Dhaka'}`,
          categoryLabel: lang === 'bn'
            ? place.catBn ?? 'এলাকা / স্টপ'
            : place.catEn ?? 'Area / Stop',
          lat,
          lng,
          source: 'local-stop',
        },
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const top = scored[0];
  return {
    items: scored.slice(0, 18).map((s) => s.item),
    topCorrectedEn: top && top.score >= 66 ? top.enName : null,
    topScore: top?.score ?? 0,
  };
}

async function fetchPhotonResults(
  query: string,
  lang: Language,
  signal: AbortSignal
): Promise<PlaceSuggestion[]> {
  const expandedQuery = splitJoinedDigits(query.trim()) || query.trim();
  const cacheKey = `${lang}::${expandedQuery.toLowerCase()}`;
  const cached = photonCache.get(cacheKey);
  if (cached) return cached;

  const langParam = lang === 'en' ? '&lang=en' : '';
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(
    expandedQuery
  )}&lat=23.7806&lon=90.4071&bbox=90.16,23.56,90.66,24.06${langParam}&limit=50`;

  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as PhotonResponse;

  const items: PlaceSuggestion[] = [];
  for (const feat of data.features ?? []) {
    const coords = feat.geometry?.coordinates;
    const props = feat.properties;
    if (!coords || !props) continue;
    const [lng, lat] = coords;
    if (!isInsideDhakaBounds(lat, lng)) continue;

    const name = (props.name ?? props.street ?? '').trim();
    if (!name) continue;

    const streetText =
      props.street && props.housenumber
        ? `${props.housenumber}, ${props.street}`
        : props.street;
    const parts = [streetText, props.suburb, props.district, props.city]
      .filter((p): p is string => Boolean(p && p.trim() && p.trim() !== name))
      .filter((p, idx, arr) => arr.indexOf(p) === idx)
      .slice(0, 3);

    items.push({
      id: `osm-p-${props.osm_type ?? 'n'}-${props.osm_id ?? `${lat}-${lng}`}`,
      mainText: name,
      secondaryText: parts.length > 0 ? parts.join(', ') : lang === 'bn' ? 'ঢাকা' : 'Dhaka',
      categoryLabel: getCategoryLabel(props.osm_key, props.osm_value, lang, name),
      lat,
      lng,
      source: 'osm',
      osmKey: props.osm_key,
      osmValue: props.osm_value,
    });
  }

  photonCache.set(cacheKey, items);
  return items;
}

async function fetchNominatimResults(
  query: string,
  lang: Language,
  signal: AbortSignal
): Promise<PlaceSuggestion[]> {
  const expandedQuery = splitJoinedDigits(query.trim()) || query.trim();
  const cacheKey = `${lang}::${expandedQuery.toLowerCase()}`;
  const cached = nominatimCache.get(cacheKey);
  if (cached) return cached;

  const acceptLang = lang === 'bn' ? 'bn,en' : 'en,bn';
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=bd&bounded=1&viewbox=90.16,24.06,90.66,23.56&limit=40&accept-language=${encodeURIComponent(
    acceptLang
  )}&q=${encodeURIComponent(expandedQuery)}`;

  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as NominatimItem[];

  const items: PlaceSuggestion[] = [];
  for (const row of data) {
    const lat = Number(row.lat);
    const lng = Number(row.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (!isInsideDhakaBounds(lat, lng)) continue;

    const fallbackName = (row.display_name ?? '').split(',')[0]?.trim() ?? '';
    const name = (row.name || fallbackName).trim();
    if (!name) continue;

    const addr = row.address;
    const parts = [
      addr?.road,
      addr?.neighbourhood ?? addr?.quarter,
      addr?.suburb ?? addr?.city_district,
    ]
      .filter((p): p is string => Boolean(p && p.trim() && p.trim() !== name))
      .filter((p, idx, arr) => arr.indexOf(p) === idx)
      .slice(0, 3);

    const secondaryFallback = (row.display_name ?? '')
      .split(',')
      .slice(1, 4)
      .map((s) => s.trim())
      .filter(Boolean)
      .join(', ');

    items.push({
      id: `osm-n-${row.place_id ?? `${row.osm_type ?? 'n'}-${row.osm_id ?? `${lat}-${lng}`}`}`,
      mainText: name,
      secondaryText:
        parts.length > 0
          ? parts.join(', ')
          : secondaryFallback || (lang === 'bn' ? 'ঢাকা' : 'Dhaka'),
      categoryLabel: getCategoryLabel(row.category, row.type, lang, name),
      lat,
      lng,
      source: 'osm',
      osmKey: row.category,
      osmValue: row.type,
    });
  }

  nominatimCache.set(cacheKey, items);
  return items;
}

/**
 * Reliable multi-source Dhaka search:
 * 1) Strict fuzzy local Dhaka directory (handles exact, prefix, Banglish phonetic & single typos — zero garbage!)
 * 2) ALWAYS sends the user's ACTUAL query to both Photon and Nominatim in parallel (never hijacks it!)
 * 3) Only falls back to a spell-corrected canonical name if BOTH Photon and Nominatim return 0 hits.
 */
export function useAutocompleteSuggestions(
  inputString: string,
  lang: Language,
  enabled: boolean,
  fares: FaresConfig | null = null
): UseAutocompleteSuggestionsReturn {
  const lastFetchedKeyRef = useRef<string | null>(null);
  const deepAbortRef = useRef<AbortController | null>(null);
  const localRef = useRef<PlaceSuggestion[]>([]);
  const photonRef = useRef<PlaceSuggestion[]>([]);
  const nomRef = useRef<PlaceSuggestion[]>([]);
  const topCorrectedRef = useRef<string | null>(null);

  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasSearchedDeep, setHasSearchedDeep] = useState(false);
  const [hasCompletedSearch, setHasCompletedSearch] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const trimmed = inputString.trim();

  const runDeepSearch = useCallback(
    (
      query: string,
      baseLocal: PlaceSuggestion[],
      basePhoton: PlaceSuggestion[],
      fallbackEn: string | null
    ) => {
      if (query.length < 2) return;
      deepAbortRef.current?.abort();
      const ctrl = new AbortController();
      deepAbortRef.current = ctrl;
      setIsLoadingMore(true);
      setError(null);

      const userQuery = splitJoinedDigits(query);
      const shouldFetchPhoton = basePhoton.length === 0;

      // ALWAYS send the user's actual query on Enter / "Search more"
      Promise.allSettled([
        shouldFetchPhoton
          ? fetchPhotonResults(userQuery, lang, ctrl.signal)
          : Promise.resolve(basePhoton),
        fetchNominatimResults(userQuery, lang, ctrl.signal),
      ])
        .then(async ([pRes, nRes]) => {
          if (ctrl.signal.aborted) return;
          let pItems = pRes.status === 'fulfilled' ? pRes.value : basePhoton;
          let nItems = nRes.status === 'fulfilled' ? nRes.value : nomRef.current;

          if (pRes.status === 'fulfilled') photonRef.current = pRes.value;
          if (nRes.status === 'fulfilled') nomRef.current = nRes.value;

          // Only fall back to strict typo correction if BOTH live sources returned zero hits
          if (
            pItems.length === 0 &&
            nItems.length === 0 &&
            fallbackEn &&
            compactStr(userQuery) !== compactStr(fallbackEn)
          ) {
            const [fpRes, fnRes] = await Promise.allSettled([
              fetchPhotonResults(fallbackEn, lang, ctrl.signal),
              fetchNominatimResults(fallbackEn, lang, ctrl.signal),
            ]);
            if (ctrl.signal.aborted) return;
            pItems = fpRes.status === 'fulfilled' ? fpRes.value : [];
            nItems = fnRes.status === 'fulfilled' ? fnRes.value : [];
            setSuggestions(mergeUniqueSuggestions(baseLocal, pItems, nItems, fallbackEn, 60));
          } else {
            setSuggestions(mergeUniqueSuggestions(baseLocal, pItems, nItems, query, 60));
          }

          setHasSearchedDeep(true);
          setHasCompletedSearch(true);
          setIsLoadingMore(false);
          if (
            pRes.status === 'rejected' &&
            nRes.status === 'rejected' &&
            baseLocal.length === 0 &&
            pItems.length === 0 &&
            nItems.length === 0
          ) {
            const err = nRes.reason ?? pRes.reason;
            setError(err instanceof Error ? err : new Error(String(err ?? 'Search failed')));
          } else {
            setError(null);
          }
        })
        .catch(() => {
          if (ctrl.signal.aborted) return;
          setHasSearchedDeep(true);
          setHasCompletedSearch(true);
          setIsLoadingMore(false);
        });
    },
    [lang]
  );

  useEffect(() => {
    if (!enabled || trimmed.length < 2) {
      deepAbortRef.current?.abort();
      lastFetchedKeyRef.current = null;
      localRef.current = [];
      photonRef.current = [];
      nomRef.current = [];
      topCorrectedRef.current = null;
      setSuggestions((prev) => (prev.length > 0 ? [] : prev));
      setError(null);
      setIsLoading(false);
      setIsLoadingMore(false);
      setHasSearchedDeep(false);
      setHasCompletedSearch(false);
      return;
    }

    const { items: localMatches, topCorrectedEn } = matchLocalDhakaPlaces(
      trimmed,
      fares,
      lang
    );
    localRef.current = localMatches;
    topCorrectedRef.current = topCorrectedEn;
    const requestKey = `${trimmed}::${lang}::${retryCount}`;

    if (lastFetchedKeyRef.current === requestKey) {
      return;
    }

    // Clear stale OSM results from the previous query immediately so Enter/searchMore never mixes them!
    photonRef.current = [];
    nomRef.current = [];
    setSuggestions(localMatches);
    setHasSearchedDeep(false);
    setHasCompletedSearch(false);
    setIsLoading(true);
    setError(null);

    let cancelled = false;
    const controller = new AbortController();
    const userQuery = splitJoinedDigits(trimmed);

    let photonDone = false;
    let nomDone = false;
    let photonOk = false;
    let nomOk = false;
    let latestPhoton: PlaceSuggestion[] = [];
    let latestNom: PlaceSuggestion[] = [];
    let firstError: unknown = null;

    const finishIfBoth = () => {
      if (!photonDone || !nomDone || cancelled) return;

      // Only if the user's exact query returned ZERO live OSM results AND we have
      // a strict local typo match, run ONE fallback query using the corrected English name!
      if (
        latestPhoton.length === 0 &&
        latestNom.length === 0 &&
        topCorrectedEn &&
        compactStr(userQuery) !== compactStr(topCorrectedEn)
      ) {
        Promise.allSettled([
          fetchPhotonResults(topCorrectedEn, lang, controller.signal),
          fetchNominatimResults(topCorrectedEn, lang, controller.signal),
        ]).then(([pRes, nRes]) => {
          if (cancelled) return;
          const pItems = pRes.status === 'fulfilled' ? pRes.value : [];
          const nItems = nRes.status === 'fulfilled' ? nRes.value : [];
          setSuggestions(mergeUniqueSuggestions(localMatches, pItems, nItems, topCorrectedEn, 60));
          setIsLoading(false);
          setHasSearchedDeep(true);
          setHasCompletedSearch(true);
          setError(null);
        });
        return;
      }

      // Supplement with alternate spelling/language for Dhaka schools, colleges, madrasas,
      // markets, bazars & junctions ONLY when the exact query returned very few live hits.
      const altInstQuery =
        latestPhoton.length + latestNom.length < 4 ? expandInstitutionQuery(userQuery) : null;
      if (altInstQuery) {
        fetchPhotonResults(altInstQuery, lang, controller.signal)
          .then((extraPhoton) => {
            if (cancelled) return;
            const mergedPhoton = [...latestPhoton, ...extraPhoton];
            photonRef.current = mergedPhoton;
            setSuggestions(
              mergeUniqueSuggestions(localMatches, mergedPhoton, latestNom, trimmed, 60)
            );
            setIsLoading(false);
            setHasSearchedDeep(nomOk);
            setHasCompletedSearch(true);
            setError(null);
          })
          .catch(() => {
            if (cancelled) return;
            setIsLoading(false);
            setHasSearchedDeep(nomOk);
            setHasCompletedSearch(true);
            setError(null);
          });
        return;
      }

      setIsLoading(false);
      setHasCompletedSearch(true);
      if (photonOk || nomOk) {
        setHasSearchedDeep(nomOk);
        setError(null);
      } else if (localMatches.length > 0) {
        setSuggestions(localMatches);
        setError(null);
      } else {
        setError(
          firstError instanceof Error
            ? firstError
            : new Error(String(firstError ?? 'Search failed'))
        );
      }
    };

    const photonTimerId = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;
      fetchPhotonResults(userQuery, lang, controller.signal)
        .then((osmMatches) => {
          photonDone = true;
          photonOk = true;
          latestPhoton = osmMatches;
          photonRef.current = osmMatches;
          if (!cancelled) {
            setSuggestions(
              mergeUniqueSuggestions(localMatches, latestPhoton, latestNom, trimmed, 60)
            );
            if (osmMatches.length > 0) {
              setIsLoading(false);
              setHasCompletedSearch(true);
            }
          }
          finishIfBoth();
        })
        .catch((err: unknown) => {
          photonDone = true;
          firstError = firstError ?? err;
          finishIfBoth();
        });
    }, 180);

    // Slightly longer debounce for Nominatim to respect its 1 req/s rate limit while Photon responds fast
    const nomTimerId = window.setTimeout(() => {
      if (cancelled) return;
      fetchNominatimResults(userQuery, lang, controller.signal)
        .then((nomMatches) => {
          nomDone = true;
          nomOk = true;
          latestNom = nomMatches;
          nomRef.current = nomMatches;
          if (!cancelled) {
            setSuggestions(
              mergeUniqueSuggestions(localMatches, latestPhoton, latestNom, trimmed, 60)
            );
            setHasSearchedDeep(true);
            if (nomMatches.length > 0) {
              setIsLoading(false);
              setHasCompletedSearch(true);
            }
          }
          finishIfBoth();
        })
        .catch((err: unknown) => {
          nomDone = true;
          firstError = firstError ?? err;
          finishIfBoth();
        });
    }, 450);

    return () => {
      cancelled = true;
      window.clearTimeout(photonTimerId);
      window.clearTimeout(nomTimerId);
      controller.abort();
      deepAbortRef.current?.abort();
    };
  }, [trimmed, lang, enabled, retryCount, fares]);

  const searchMore = useCallback(() => {
    if (trimmed.length < 2 || isLoadingMore) return;
    runDeepSearch(trimmed, localRef.current, photonRef.current, topCorrectedRef.current);
  }, [trimmed, isLoadingMore, runDeepSearch]);

  const retry = useCallback(() => {
    lastFetchedKeyRef.current = null;
    setError(null);
    setRetryCount((c) => c + 1);
  }, []);

  const resetSession = useCallback(() => {
    deepAbortRef.current?.abort();
    lastFetchedKeyRef.current = null;
    localRef.current = [];
    photonRef.current = [];
    nomRef.current = [];
    topCorrectedRef.current = null;
    setError(null);
    setSuggestions([]);
    setIsLoading(false);
    setIsLoadingMore(false);
    setHasSearchedDeep(false);
    setHasCompletedSearch(false);
  }, []);

  return {
    suggestions,
    isLoading,
    isLoadingMore,
    hasSearchedDeep,
    hasCompletedSearch,
    error,
    searchMore,
    retry,
    resetSession,
  };
}
