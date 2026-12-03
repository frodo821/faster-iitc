package org.exarhteam.iitc_mobile.share

import android.content.Intent
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.AbsListView
import android.widget.AdapterView
import android.widget.ListView
import androidx.fragment.app.Fragment

class IntentListFragment : Fragment(), AbsListView.OnScrollListener, AdapterView.OnItemClickListener {
    private var mAdapter: IntentAdapter? = null
    private var mIntents: ArrayList<Intent>? = null
    private var mListView: ListView? = null
    private var mScrollIndex = 0
    private var mScrollTop = 0

    val icon: Int
        get() = arguments!!.getInt("icon")

    val title: String?
        get() = arguments!!.getString("title")

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View {
        val args = arguments!!

        @Suppress("DEPRECATION")
        val intents: ArrayList<Intent>? = args.getParcelableArrayList("intents")
        mIntents = intents

        val adapter = IntentAdapter(activity!!)
        mAdapter = adapter
        adapter.setIntents(intents!!)

        val listView = ListView(activity)
        mListView = listView
        listView.adapter = adapter
        if (mScrollIndex != -1 && mScrollTop != -1) {
            listView.setSelectionFromTop(mScrollIndex, mScrollTop)
        }
        listView.setOnScrollListener(this)
        listView.onItemClickListener = this

        return listView
    }

    override fun onItemClick(parent: AdapterView<*>?, view: View?, position: Int, id: Long) {
        (activity as ShareActivity).launch(mAdapter!!.getItem(position)!!)
    }

    override fun onScroll(lv: AbsListView?, firstItem: Int, visibleItems: Int, totalItems: Int) {
        val listView = mListView!!
        mScrollIndex = listView.firstVisiblePosition
        val v = listView.getChildAt(0)
        mScrollTop = v?.top ?: 0
    }

    override fun onScrollStateChanged(view: AbsListView?, scrollState: Int) {}
}
