package ir.bbehrouz.tikechin;

import android.content.pm.ActivityInfo;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "GameOrientation")
public class GameOrientationPlugin extends Plugin {

    @PluginMethod
    public void setOrientation(PluginCall call) {
        boolean landscape = Boolean.TRUE.equals(call.getBoolean("landscape"));
        getActivity().runOnUiThread(() -> {
            try {
                getActivity().setRequestedOrientation(landscape
                    ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                    : ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
                call.resolve();
            } catch (RuntimeException exception) {
                call.reject("Unable to set game orientation", exception);
            }
        });
    }
}
