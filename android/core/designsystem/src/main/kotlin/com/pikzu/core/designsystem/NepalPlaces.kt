package com.pikzu.core.designsystem

// Same data as packages/contracts/src/nepal-places.ts: keep them in step.

/** A province with all its districts and its major cities (city to district). */
data class NepalProvince(val name: String, val districts: List<String>, val cities: List<Pair<String, String>>)

/** Nepal's 7 provinces and all 77 districts. */
val NEPAL_PROVINCES = listOf(
    NepalProvince(
        "Koshi",
        listOf("Bhojpur", "Dhankuta", "Ilam", "Jhapa", "Khotang", "Morang", "Okhaldhunga", "Panchthar", "Sankhuwasabha", "Solukhumbu", "Sunsari", "Taplejung", "Terhathum", "Udayapur"),
        listOf("Biratnagar" to "Morang", "Dharan" to "Sunsari", "Itahari" to "Sunsari", "Inaruwa" to "Sunsari", "Damak" to "Jhapa", "Birtamod" to "Jhapa", "Mechinagar" to "Jhapa", "Bhadrapur" to "Jhapa", "Urlabari" to "Morang", "Ilam" to "Ilam", "Dhankuta" to "Dhankuta", "Gaighat" to "Udayapur", "Phidim" to "Panchthar"),
    ),
    NepalProvince(
        "Madhesh",
        listOf("Bara", "Dhanusha", "Mahottari", "Parsa", "Rautahat", "Saptari", "Sarlahi", "Siraha"),
        listOf("Birgunj" to "Parsa", "Janakpur" to "Dhanusha", "Kalaiya" to "Bara", "Jitpur Simara" to "Bara", "Rajbiraj" to "Saptari", "Lahan" to "Siraha", "Siraha" to "Siraha", "Malangwa" to "Sarlahi", "Gaur" to "Rautahat", "Jaleshwar" to "Mahottari"),
    ),
    NepalProvince(
        "Bagmati",
        listOf("Bhaktapur", "Chitwan", "Dhading", "Dolakha", "Kathmandu", "Kavrepalanchok", "Lalitpur", "Makwanpur", "Nuwakot", "Ramechhap", "Rasuwa", "Sindhuli", "Sindhupalchok"),
        listOf("Kathmandu" to "Kathmandu", "Lalitpur" to "Lalitpur", "Bhaktapur" to "Bhaktapur", "Kirtipur" to "Kathmandu", "Tokha" to "Kathmandu", "Budhanilkantha" to "Kathmandu", "Madhyapur Thimi" to "Bhaktapur", "Bharatpur" to "Chitwan", "Ratnanagar" to "Chitwan", "Hetauda" to "Makwanpur", "Banepa" to "Kavrepalanchok", "Dhulikhel" to "Kavrepalanchok", "Panauti" to "Kavrepalanchok", "Bidur" to "Nuwakot", "Charikot" to "Dolakha"),
    ),
    NepalProvince(
        "Gandaki",
        listOf("Baglung", "Gorkha", "Kaski", "Lamjung", "Manang", "Mustang", "Myagdi", "Nawalpur", "Parbat", "Syangja", "Tanahun"),
        listOf("Pokhara" to "Kaski", "Damauli" to "Tanahun", "Gorkha" to "Gorkha", "Baglung" to "Baglung", "Waling" to "Syangja", "Putalibazar" to "Syangja", "Kawasoti" to "Nawalpur", "Besisahar" to "Lamjung", "Beni" to "Myagdi", "Kusma" to "Parbat"),
    ),
    NepalProvince(
        "Lumbini",
        listOf("Arghakhanchi", "Banke", "Bardiya", "Dang", "Gulmi", "Kapilvastu", "Parasi", "Palpa", "Pyuthan", "Rolpa", "Rukum East", "Rupandehi"),
        listOf("Butwal" to "Rupandehi", "Bhairahawa" to "Rupandehi", "Tilottama" to "Rupandehi", "Nepalgunj" to "Banke", "Kohalpur" to "Banke", "Ghorahi" to "Dang", "Tulsipur" to "Dang", "Tansen" to "Palpa", "Taulihawa" to "Kapilvastu", "Gulariya" to "Bardiya", "Parasi" to "Parasi", "Sandhikharka" to "Arghakhanchi", "Tamghas" to "Gulmi"),
    ),
    NepalProvince(
        "Karnali",
        listOf("Dailekh", "Dolpa", "Humla", "Jajarkot", "Jumla", "Kalikot", "Mugu", "Rukum West", "Salyan", "Surkhet"),
        listOf("Birendranagar" to "Surkhet", "Dailekh" to "Dailekh", "Jumla" to "Jumla", "Salyan" to "Salyan", "Jajarkot" to "Jajarkot", "Musikot" to "Rukum West"),
    ),
    NepalProvince(
        "Sudurpashchim",
        listOf("Achham", "Baitadi", "Bajhang", "Bajura", "Dadeldhura", "Darchula", "Doti", "Kailali", "Kanchanpur"),
        listOf("Dhangadhi" to "Kailali", "Tikapur" to "Kailali", "Mahendranagar" to "Kanchanpur", "Dadeldhura" to "Dadeldhura", "Dipayal" to "Doti", "Baitadi" to "Baitadi"),
    ),
)

/** A province's places: its cities first, then its districts (no duplicates). */
fun placesIn(province: String): List<String> =
    NEPAL_PROVINCES.firstOrNull { it.name == province }?.let { p -> (p.cities.map { it.first } + p.districts).distinct() }.orEmpty()

/** Every city and district in Nepal, for free-text pickers. */
val NEPAL_PLACES: List<String> = NEPAL_PROVINCES.flatMap { p -> p.cities.map { it.first } + p.districts }.distinct()

/** The province a city or district belongs to (case-insensitive), or null. */
fun provinceOf(place: String): String? = place.trim().let { q ->
    NEPAL_PROVINCES.firstOrNull { p -> p.districts.any { it.equals(q, true) } || p.cities.any { it.first.equals(q, true) } }?.name
}
