package app.beeroon.directory;

import android.net.Uri;

import com.google.androidbrowserhelper.trusted.LauncherActivity;

public final class BeeroonActivity extends LauncherActivity {
    @Override
    protected Uri getLaunchingUrl() {
        Uri target = getIntent().getData();
        if (target != null && "https".equalsIgnoreCase(target.getScheme())
                && ("beeroon.ir".equalsIgnoreCase(target.getHost())
                    || "beeroon.vercel.app".equalsIgnoreCase(target.getHost()))
                && target.getUserInfo() == null && (target.getPort() == -1 || target.getPort() == 443)) {
            return target;
        }
        return Uri.parse(getString(R.string.start_url));
    }
}
