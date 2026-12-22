plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.compose.compiler)
}

android {
    namespace = "app.buddyai.chat"
    compileSdk { version = release(37) { minorApiLevel = 2 } }
    defaultConfig {
        applicationId = "app.buddyai.chat"
        minSdk = 26
        targetSdk = 37
        versionCode = 2
        versionName = "2.0"
    }
    // กุญแจจริงสำหรับ Play อยู่นอก repo ส่งเข้ามาทางตัวแปรแวดล้อม ถ้าไม่มีก็เซ็นด้วยกุญแจทดสอบเพื่อให้ลงเครื่องลองได้
    val keystore = System.getenv("BUDDY_KEYSTORE")
    signingConfigs {
        if (keystore != null) create("play") {
            storeFile = file(keystore)
            storePassword = System.getenv("BUDDY_KEYSTORE_PASSWORD")
            keyAlias = System.getenv("BUDDY_KEY_ALIAS")
            keyPassword = System.getenv("BUDDY_KEY_PASSWORD")
        }
    }
    buildTypes {
        release {
            signingConfig = signingConfigs.getByName(if (keystore != null) "play" else "debug")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }
}

dependencies {
    implementation(project(":shared"))
    implementation(libs.activity.compose)
    implementation(libs.core.ktx)
    implementation(libs.core.splashscreen)
    implementation(libs.browser)
    implementation(libs.exifinterface)
    implementation(libs.ads)
    implementation(libs.ump)
    // ไลบรารีโฆษณาดึง fragment รุ่นเก่ามา ซึ่งใช้ร่วมกับหน้าต่างเลือกรูปไม่ได้
    implementation(libs.fragment)
}
