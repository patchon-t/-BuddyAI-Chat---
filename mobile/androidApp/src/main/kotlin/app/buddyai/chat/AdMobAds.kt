package app.buddyai.chat

import android.app.Activity
import app.buddyai.AdResult
import app.buddyai.RewardedAds
import com.google.android.gms.ads.AdError
import com.google.android.gms.ads.AdRequest
import com.google.android.gms.ads.FullScreenContentCallback
import com.google.android.gms.ads.LoadAdError
import com.google.android.gms.ads.MobileAds
import com.google.android.gms.ads.RequestConfiguration
import com.google.android.gms.ads.rewarded.RewardedAd
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback
import com.google.android.gms.ads.rewarded.ServerSideVerificationOptions
import com.google.android.ump.ConsentRequestParameters
import com.google.android.ump.UserMessagingPlatform
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withTimeoutOrNull

/** โฆษณาแลกเหรียญของ AdMob · Google แจ้งเซิร์ฟเวอร์เองว่าดูจบจริง (SSV) แอปโกงเหรียญเองไม่ได้ */
class AdMobAds(override val appId: String, private val activity: () -> Activity?) : RewardedAds {
    private var ready = false

    /** ถามความยินยอมในประเทศที่กฎหมายกำหนด ถามไม่ได้ก็ข้ามไปขอโฆษณาตามสิทธิ์ที่มี */
    private suspend fun prepare(a: Activity): Boolean {
        val info = UserMessagingPlatform.getConsentInformation(a)
        val done = CompletableDeferred<Unit>()
        info.requestConsentInfoUpdate(a, ConsentRequestParameters.Builder().build(), {
            UserMessagingPlatform.loadAndShowConsentFormIfRequired(a) { done.complete(Unit) }
        }, { done.complete(Unit) })
        done.await()
        if (!info.canRequestAds()) return false
        if (!ready) {
            MobileAds.setRequestConfiguration(RequestConfiguration.Builder().setMaxAdContentRating(RequestConfiguration.MAX_AD_CONTENT_RATING_T).build())
            MobileAds.initialize(a)
            ready = true
        }
        return true
    }

    override suspend fun show(unit: String, userId: String, token: String): AdResult {
        val a = activity() ?: return AdResult.NoAd
        if (!prepare(a)) return AdResult.NoAd
        val loaded = CompletableDeferred<RewardedAd?>()
        RewardedAd.load(a, unit, AdRequest.Builder().build(), object : RewardedAdLoadCallback() {
            override fun onAdLoaded(ad: RewardedAd) { loaded.complete(ad) }
            override fun onAdFailedToLoad(error: LoadAdError) { loaded.complete(null) }
        })
        val ad = withTimeoutOrNull(20_000) { loaded.await() } ?: return AdResult.NoAd
        ad.setServerSideVerificationOptions(ServerSideVerificationOptions.Builder().setUserId(userId).setCustomData(token).build())
        val result = CompletableDeferred<AdResult>()
        var earned = false
        ad.fullScreenContentCallback = object : FullScreenContentCallback() {
            override fun onAdDismissedFullScreenContent() { result.complete(if (earned) AdResult.Earned else AdResult.Closed) }
            override fun onAdFailedToShowFullScreenContent(error: AdError) { result.complete(AdResult.NoAd) }
        }
        val now = activity() ?: return AdResult.NoAd
        ad.show(now) { earned = true }
        return result.await()
    }
}
