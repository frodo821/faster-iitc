package org.exarhteam.iitc_mobile

import android.content.Context
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.AdapterView
import android.widget.AdapterView.OnItemClickListener
import android.widget.AdapterView.OnItemLongClickListener
import android.widget.AdapterView.OnItemSelectedListener
import android.widget.ArrayAdapter
import android.widget.CheckedTextView
import android.widget.ListView
import android.widget.Spinner
import org.json.JSONArray
import org.json.JSONException

class IITC_MapSettings(private val mIitc: IITC_Mobile) :
    OnItemSelectedListener, OnItemClickListener, OnItemLongClickListener {

    private inner class HighlighterAdapter(resource: Int) : ArrayAdapter<String>(mIitc, resource) {
        private val mComparator = HighlighterComparator()

        init {
            clear()
        }

        override fun add(`object`: String?) {
            super.remove(`object`) // to avoid duplicates
            super.add(`object`)
            super.sort(mComparator)
        }

        override fun clear() {
            super.clear()
            add("No Highlights") // Probably must be the same as window._no_highlighter
        }
    }

    private class HighlighterComparator : Comparator<String> {
        override fun compare(lhs: String, rhs: String): Int {
            // Move "No Highlights" on top. Sort the rest alphabetically
            return if (lhs == "No Highlights") {
                -1000
            } else if (rhs == "No Highlights") {
                1000
            } else {
                lhs.compareTo(rhs)
            }
        }
    }

    private class Layer {
        var active = false
        var id = 0
        lateinit var name: String

        override fun toString(): String {
            return name
        }
    }

    private inner class LayerAdapter(resource: Int) : ArrayAdapter<Layer>(mIitc, resource) {
        override fun getView(position: Int, convertView: View?, parent: ViewGroup): View {
            val item = getItem(position)
            val view = super.getView(position, convertView, parent)

            if (view is CheckedTextView) {
                view.isChecked = item!!.active
            }
            return view
        }
    }

    private val mHighlighters: ArrayAdapter<String> = HighlighterAdapter(R.layout.list_item_narrow)
    private val mBaseLayers: ArrayAdapter<Layer> = LayerAdapter(R.layout.list_item_narrow)
    private val mOverlayLayers: ArrayAdapter<Layer> = LayerAdapter(R.layout.checked_textview)

    private val mSpinnerBaseMap: Spinner
    private val mSpinnerHighlighter: Spinner
    private val mListViewOverlayLayers: ListView

    private var mActiveHighlighter: String? = null
    private var mActiveLayer = 0

    private var mLoading = true
    private var mDisableListeners = false

    init {
        mHighlighters.setDropDownViewResource(R.layout.list_item_selectable)
        mBaseLayers.setDropDownViewResource(R.layout.list_item_selectable)

        val inflater = mIitc.getSystemService(Context.LAYOUT_INFLATER_SERVICE) as LayoutInflater
        val header = inflater.inflate(R.layout.map_options_header, null)

        mSpinnerHighlighter = header.findViewById(R.id.spinnerHighlighter)
        mSpinnerBaseMap = header.findViewById(R.id.spinnerBaseLayer)
        mListViewOverlayLayers = mIitc.findViewById(R.id.right_drawer)

        mListViewOverlayLayers.addHeaderView(header)

        mSpinnerHighlighter.adapter = mHighlighters
        mSpinnerBaseMap.adapter = mBaseLayers
        mListViewOverlayLayers.adapter = mOverlayLayers

        mSpinnerHighlighter.onItemSelectedListener = this
        mSpinnerBaseMap.onItemSelectedListener = this
        mListViewOverlayLayers.onItemClickListener = this
        mListViewOverlayLayers.onItemLongClickListener = this
    }

    private fun setLayer(layer: Layer) {
        if (!mLoading) {
            mIitc.webView.loadUrl(
                "javascript: window.layerChooser.showLayer(" + layer.id + "," + layer.active + ");"
            )
        }
    }

    fun addPortalHighlighter(name: String?) {
        mHighlighters.add(name)

        // to select active highlighter. must be called every time because of sorting
        setActiveHighlighter(mActiveHighlighter)
    }

    fun onBootFinished() {
        mLoading = false
    }

    override fun onItemClick(parent: AdapterView<*>?, view: View?, position: Int, id: Long) {
        if (mDisableListeners) return
        val index = position - 1 // The ListView header counts as an item as well.

        val item = mOverlayLayers.getItem(index)!!
        item.active = !item.active
        setLayer(item)
        mOverlayLayers.notifyDataSetChanged()
    }

    override fun onItemLongClick(parent: AdapterView<*>?, view: View?, position: Int, id: Long): Boolean {
        if (mDisableListeners || position == 0) return false
        val index = position - 1 // The ListView header counts as an item as well.
        mIitc.webView.loadUrl(
            "javascript: " +
                    "var data = window.layerChooser._layers[" + mOverlayLayers.getItem(index)!!.id + "];" +
                    "window.layerChooser._onLongClick(data);"
        )

        return true
    }

    override fun onItemSelected(parent: AdapterView<*>, view: View?, position: Int, id: Long) {
        if (mLoading) return
        if (mDisableListeners) return

        if (parent == mSpinnerHighlighter) {
            val name = mHighlighters.getItem(position)
            mIitc.webView.loadUrl("javascript: window.changePortalHighlights('$name')")
        } else if (parent == mSpinnerBaseMap) {
            mBaseLayers.getItem(mActiveLayer)!!.active = false // set old layer to hidden, but no need to really hide

            val layer = mBaseLayers.getItem(position)!!
            layer.active = true
            setLayer(layer)
        }
    }

    override fun onNothingSelected(parent: AdapterView<*>?) {
        // ignore
    }

    fun reset() {
        mHighlighters.clear()
        mBaseLayers.clear()
        mOverlayLayers.clear()

        mIitc.navigationHelper.setHighlighter(null)

        mLoading = true
    }

    fun setActiveHighlighter(name: String?) {
        mActiveHighlighter = name

        val position = mHighlighters.getPosition(mActiveHighlighter)
        if (position >= 0 && position < mHighlighters.count) {
            mSpinnerHighlighter.setSelection(position)
        }

        mIitc.navigationHelper.setHighlighter(name)
    }

    fun setLayers(base_layer: String?, overlay_layer: String?) {
        /*
         * the layer strings have a form like:
         * [{"layerId":27,"name":"MapQuest OSM","active":true},
         * {"layerId":28,"name":"Default Ingress Map","active":false}]
         * Put it in a JSONArray and parse it
         */
        val base_layers: JSONArray
        val overlay_layers: JSONArray

        try {
            base_layers = JSONArray(base_layer)
            overlay_layers = JSONArray(overlay_layer)
        } catch (e: JSONException) {
            Log.w(e)
            return
        }

        mDisableListeners = true

        mActiveLayer = 0
        mBaseLayers.setNotifyOnChange(false)
        mBaseLayers.clear()
        for (i in 0 until base_layers.length()) {
            try {
                val layerObj = base_layers.getJSONObject(i)
                val layer = Layer()

                layer.id = layerObj.getInt("layerId")
                layer.name = layerObj.getString("name")
                layer.active = layerObj.getBoolean("active")

                if (layer.active) {
                    // getCount() will be the index of the layer we are about to add
                    mActiveLayer = mBaseLayers.count
                }

                mBaseLayers.add(layer)
            } catch (e: JSONException) {
                Log.w(e)
            }
        }
        mBaseLayers.notifyDataSetChanged()
        mSpinnerBaseMap.setSelection(mActiveLayer)

        mOverlayLayers.setNotifyOnChange(false)
        mOverlayLayers.clear()
        for (i in 0 until overlay_layers.length()) {
            try {
                val layerObj = overlay_layers.getJSONObject(i)
                val layer = Layer()

                layer.id = layerObj.getInt("layerId")
                layer.name = layerObj.getString("name")
                layer.active = layerObj.getBoolean("active")

                mOverlayLayers.add(layer)
            } catch (e: JSONException) {
                Log.w(e)
            }
        }
        mOverlayLayers.notifyDataSetChanged()

        mDisableListeners = false
    }
}
