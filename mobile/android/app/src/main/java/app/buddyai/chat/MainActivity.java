package app.buddyai.chat;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.io.ByteArrayInputStream;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // หัวเว็บไม่ได้เว้นที่ให้แถบสถานะ จึงเว้นขอบจอ (และแป้นพิมพ์) ที่ตัวแอปแทน
        View frame = (View) getBridge().getWebView().getParent();
        frame.setBackgroundColor(Color.parseColor("#12142a"));
        ViewCompat.setOnApplyWindowInsetsListener(frame, (v, insets) -> {
            Insets i = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime()
            );
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsetsCompat.CONSUMED;
        });

        // ในแอปใช้ AdMob เท่านั้น: ไม่โหลด AdSense ของเว็บ เพราะ AdSense ใช้ใน WebView ของแอปไม่ได้
        getBridge().setWebViewClient(
            new BridgeWebViewClient(getBridge()) {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    String host = request.getUrl().getHost();
                    if (host != null && (host.equals("googlesyndication.com") || host.endsWith(".googlesyndication.com"))) {
                        return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
                    }
                    return super.shouldInterceptRequest(view, request);
                }
            }
        );
    }
}
