import React from 'react'

// لوجو ZED WEST الجديد (نفس أسلوب ZED ZAYED): كلمة ZED + العلامة + WEST
// بياخد لون النص (currentColor) فيبان في الثيم الداكن والفاتح
export default function ZedWestLogo({ className = '' }) {
  return (
    <span className={'zw-logo ' + className} role="img" aria-label="ZED WEST" data-no-i18n>
      <span>ZED</span><i className="zw-mark" /><span>WEST</span>
    </span>
  )
}
