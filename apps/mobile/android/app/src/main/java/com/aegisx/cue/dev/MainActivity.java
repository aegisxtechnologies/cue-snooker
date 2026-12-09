package com.aegisx.cue.dev;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(CueNative.class);
        super.onCreate(savedInstanceState);
    }
}
