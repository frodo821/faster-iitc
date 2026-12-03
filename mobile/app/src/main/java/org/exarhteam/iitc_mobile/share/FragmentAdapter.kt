package org.exarhteam.iitc_mobile.share

import androidx.fragment.app.Fragment
import androidx.fragment.app.FragmentManager
import androidx.fragment.app.FragmentPagerAdapter

@Suppress("DEPRECATION")
class FragmentAdapter(fm: FragmentManager) : FragmentPagerAdapter(fm) {
    private val mTabs: MutableList<IntentListFragment> = ArrayList()

    fun add(fragment: IntentListFragment) {
        mTabs.add(fragment)
    }

    override fun getCount(): Int = mTabs.size

    override fun getItem(position: Int): Fragment = mTabs[position]

    override fun getPageTitle(position: Int): CharSequence? = mTabs[position].title
}
