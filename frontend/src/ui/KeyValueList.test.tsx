import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { resetAfterEachTest } from '../test/hooks'
import { KeyValueList } from './KeyValueList'

resetAfterEachTest()

describe('KeyValueList', () => {
  it('is a description list of pairs', () => {
    const { container } = render(
      <KeyValueList
        items={[
          { label: 'Storeys', value: '2' },
          { label: 'Walls', value: 'New plaster' },
        ]}
      />,
    )
    expect(container.querySelector('dl')).toBeInTheDocument()
    expect(container.querySelectorAll('dt')).toHaveLength(2)
    expect(screen.getByText('New plaster').tagName).toBe('DD')
  })
})
