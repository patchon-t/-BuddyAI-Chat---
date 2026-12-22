plugins {
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.android.kmp.library)
    alias(libs.plugins.compose.multiplatform)
    alias(libs.plugins.compose.compiler)
    alias(libs.plugins.kotlin.serialization)
}

kotlin {
    jvmToolchain(21)

    android {
        namespace = "app.buddyai.shared"
        compileSdk { version = release(37) { minorApiLevel = 2 } }
        minSdk = 26
        androidResources { enable = true }
    }
    // เดสก์ท็อปมีไว้ทดสอบหน้าจอและตรรกะโดยไม่ต้องใช้มือถือ ไม่ได้ปล่อยเป็นแอป
    jvm("desktop")
    // iOS: โค้ดทั้งหมดใน commonMain ใช้ร่วมกัน ต้องสร้างแอปบนเครื่อง Mac
    listOf(iosArm64(), iosSimulatorArm64()).forEach {
        it.binaries.framework { baseName = "Shared"; isStatic = true }
    }

    sourceSets {
        val desktopMain by getting
        val desktopTest by getting
        commonMain.dependencies {
            api(libs.compose.runtime)
            api(libs.compose.foundation)
            api(libs.compose.ui)
            api(libs.compose.material3)
            implementation(libs.compose.resources)
            implementation(libs.serialization.json)
            api(libs.coroutines.core)
            api(libs.ktor.core)
            implementation(libs.coil.compose)
            implementation(libs.coil.ktor)
        }
        commonTest.dependencies { implementation(kotlin("test")) }
        androidMain.dependencies {
            implementation(libs.ktor.okhttp)
            implementation(libs.activity.compose)
        }
        iosMain.dependencies { implementation(libs.ktor.darwin) }
        desktopMain.dependencies {
            implementation(compose.desktop.currentOs)
            implementation(libs.ktor.okhttp)
            implementation(libs.coroutines.swing)
        }
        desktopTest.dependencies {
            implementation(kotlin("test-junit"))
            implementation(libs.compose.ui.test)
        }
    }
}

compose.resources { packageOfResClass = "app.buddyai.res" }
