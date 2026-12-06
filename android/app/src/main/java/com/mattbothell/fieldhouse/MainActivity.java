package com.mattbothell.fieldhouse;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Answers the web app's /api requests natively (see Relay.java).
        bridge.setWebViewClient(new Relay(bridge));
    }
}
